import { AUDIO_TYPES, IMAGE_TYPES, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from "@/lib/ai/media";
import { reporterKeyForPhone } from "@/lib/crypto";
import { DomainError } from "@/lib/domain/errors";
import { env } from "@/lib/env";
import { runAfterResponse } from "@/lib/http/after";
import { rateLimit } from "@/lib/http/rate-limit";
import { log } from "@/lib/log";
import { checkVendor } from "@/lib/shield/check";
import { reportScamAccount } from "@/lib/shield/registry";
import type { ShieldInput } from "@/lib/shield/types";
import { fetchTwilioMedia, formatVerdict, HELP_TEXT, parseReport, sendWhatsApp, verifyTwilio, whatsappEnabled } from "@/lib/shield/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

function twiml(): Response {
  return new Response(EMPTY_TWIML, { status: 200, headers: { "Content-Type": "text/xml" } });
}

/**
 * POST /api/shield/whatsapp: Twilio calls this for every WhatsApp message sent to the Shield number. The reply is sent
 * after this returns (through Twilio's API), because reading a screenshot or voice note can take longer than Twilio waits.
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

  runAfterResponse("shield-whatsapp", async () => {
    try {
      await rateLimit(`shield-wa:${reporterKeyForPhone("wa", from)}`, 20, 3_600);
    } catch (err) {
      if (err instanceof DomainError && err.code === "rate_limited") return sendWhatsApp(from, "You've sent a lot of checks this hour. Try again a little later.");
      throw err;
    }
    await reply(from, body, params);
  });
  return twiml();
}

async function reply(from: string, body: string, params: Record<string, string>): Promise<void> {
  const media = Number(params.NumMedia ?? "0");
  if (!media && (!body || /^(hi|hello|help|start|menu|hey)\b/i.test(body))) return sendWhatsApp(from, HELP_TEXT);

  const report = parseReport(body);
  if (report) {
    try {
      const r = await reportScamAccount({ ...report, channel: "whatsapp", reporterKey: reporterKeyForPhone("wa", from) });
      return sendWhatsApp(from, r.created ? `Thank you. Account ${report.accountNumber} is now reported. Your report will warn the next person who checks it.` : `Thanks, your report on ${report.accountNumber} is updated.`);
    } catch (err) {
      if (err instanceof DomainError) return sendWhatsApp(from, err.userMessage);
      throw err;
    }
  }

  const input: ShieldInput = { chatText: body || undefined, bankName: body || undefined };
  if (media > 0) {
    const type = (params.MediaContentType0 ?? "").toLowerCase().split(";")[0]!;
    const url = params.MediaUrl0 ?? "";
    if ((IMAGE_TYPES as readonly string[]).includes(type)) {
      const m = await fetchTwilioMedia(url);
      if (m.bytes.length > MAX_IMAGE_BYTES * 3) return sendWhatsApp(from, "That image is too large. Send a normal screenshot.");
      input.image = { bytes: m.bytes, mimeType: type };
    } else if ((AUDIO_TYPES as readonly string[]).includes(type)) {
      const m = await fetchTwilioMedia(url);
      if (m.bytes.length > MAX_AUDIO_BYTES) return sendWhatsApp(from, "That voice note is too long. Voice notes up to about 3 minutes work.");
      input.audio = { bytes: m.bytes, mimeType: type, filename: type.includes("ogg") ? "voice-note.ogg" : "voice-note.m4a" };
    } else {
      return sendWhatsApp(from, "I can read chat screenshots and voice notes. Send one of those, or paste the chat as text.");
    }
  }

  await sendWhatsApp(from, "🔎 Checking this vendor…");
  try {
    const result = await checkVendor(input, "whatsapp");
    await sendWhatsApp(from, formatVerdict(result, env().APP_BASE_URL.replace(/\/+$/, "")));
  } catch (err) {
    if (err instanceof DomainError) return sendWhatsApp(from, err.userMessage);
    await sendWhatsApp(from, "Sorry, Shield couldn't finish that check. Try again in a minute.");
    throw err;
  }
}
