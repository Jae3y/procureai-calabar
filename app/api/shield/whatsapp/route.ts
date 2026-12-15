import { AUDIO_TYPES, IMAGE_TYPES, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from "@/lib/ai/media";
import { reporterKeyForPhone } from "@/lib/crypto";
import { DomainError } from "@/lib/domain/errors";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/http/rate-limit";
import { log } from "@/lib/log";
import { checkVendor } from "@/lib/shield/check";
import { reportScamAccount } from "@/lib/shield/registry";
import type { ShieldInput } from "@/lib/shield/types";
import { fetchTwilioMedia, formatVerdict, HELP_TEXT, parseReport, verifyTwilio, whatsappEnabled } from "@/lib/shield/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Twilio waits 15 s for this response; the reply has to be inside it (a trial number can't send free text via the API). */
const REPLY_BUDGET_MS = 13_000;

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

/** The reply goes back as TwiML: an empty response sends nothing. */
function twiml(message?: string): Response {
  const inner = message ? `<Message>${escapeXml(message)}</Message>` : "";
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, { status: 200, headers: { "Content-Type": "text/xml; charset=utf-8" } });
}

/**
 * POST /api/shield/whatsapp: Twilio calls this for every WhatsApp message sent to the Shield number, and the verdict
 * goes back in the response itself. Work is capped at REPLY_BUDGET_MS: the AI reader gets what time is left and, if it
 * is late, the rules, bank and registry still decide.
 */
export async function POST(req: Request): Promise<Response> {
  if (!whatsappEnabled()) return new Response("WhatsApp is not set up", { status: 503 });
  const raw = await req.text();
  const params = Object.fromEntries(new URLSearchParams(raw));
  // Twilio signs the public URL it called. Behind Vercel, rebuild it from APP_BASE_URL rather than the internal host.
  const url = `${env().APP_BASE_URL.replace(/\/+$/, "")}/api/shield/whatsapp`;
  if (!verifyTwilio(url, params, req.headers.get("x-twilio-signature"))) {
    log.warn({ url }, "shield: WhatsApp webhook with a bad signature");
    return new Response("bad signature", { status: 403 });
  }
  const from = params.From ?? "";
  const body = (params.Body ?? "").trim();
  if (!from.startsWith("whatsapp:")) return twiml();

  try {
    await rateLimit(`shield-wa:${reporterKeyForPhone("wa", from)}`, 20, 3_600);
  } catch (err) {
    if (err instanceof DomainError && err.code === "rate_limited") return twiml("You've sent a lot of checks this hour. Try again a little later.");
    throw err;
  }

  const deadline = Date.now() + REPLY_BUDGET_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string>((resolve) => {
    timer = setTimeout(() => resolve("That one is taking longer than usual to read. Paste the vendor's chat as text, or try again in a minute."), REPLY_BUDGET_MS);
  });
  try {
    const text = await Promise.race([
      reply(body, params, deadline).catch((err: unknown) => {
        log.error({ err: String(err) }, "shield: WhatsApp check failed");
        return err instanceof DomainError ? err.userMessage : "Sorry, Shield couldn't finish that check. Try again in a minute.";
      }),
      late,
    ]);
    return twiml(text);
  } finally {
    clearTimeout(timer);
  }
}

async function reply(body: string, params: Record<string, string>, deadline: number): Promise<string> {
  const media = Number(params.NumMedia ?? "0");
  if (!media && (!body || /^(hi|hello|help|start|menu|hey)\b/i.test(body))) return HELP_TEXT;

  const report = parseReport(body);
  if (report) {
    const r = await reportScamAccount({ ...report, channel: "whatsapp", reporterKey: reporterKeyForPhone("wa", params.From ?? "") });
    return r.created ? `Thank you. Account ${report.accountNumber} is now reported. Your report will warn the next person who checks it.` : `Thanks, your report on ${report.accountNumber} is updated.`;
  }

  const input: ShieldInput = { chatText: body || undefined, bankName: body || undefined };
  if (media > 0) {
    const type = (params.MediaContentType0 ?? "").toLowerCase().split(";")[0]!;
    const url = params.MediaUrl0 ?? "";
    if ((IMAGE_TYPES as readonly string[]).includes(type)) {
      const m = await fetchTwilioMedia(url);
      if (m.bytes.length > MAX_IMAGE_BYTES * 3) return "That image is too large. Send a normal screenshot.";
      input.image = { bytes: m.bytes, mimeType: type };
    } else if ((AUDIO_TYPES as readonly string[]).includes(type)) {
      const m = await fetchTwilioMedia(url);
      if (m.bytes.length > MAX_AUDIO_BYTES) return "That voice note is too long. Voice notes up to about 3 minutes work.";
      input.audio = { bytes: m.bytes, mimeType: type, filename: type.includes("ogg") ? "voice-note.ogg" : "voice-note.m4a" };
    } else {
      return "I can read chat screenshots and voice notes. Send one of those, or paste the chat as text.";
    }
  }

  // Leave ~2 s after the AI for the bank lookup, registry and saving the check.
  const aiDeadlineMs = Math.max(1_500, deadline - Date.now() - 2_000);
  const result = await checkVendor(input, "whatsapp", { aiDeadlineMs });
  return formatVerdict(result, env().APP_BASE_URL.replace(/\/+$/, ""));
}
