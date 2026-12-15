import { reporterKeyForPhone } from "@/lib/crypto";
import { DomainError } from "@/lib/domain/errors";
import { env } from "@/lib/env";
import { MAX_WEBHOOK_BYTES, readTextLimited, tooLargeResponse } from "@/lib/http/body";
import { runAfterResponse } from "@/lib/http/after";
import { rateLimit } from "@/lib/http/rate-limit";
import { log } from "@/lib/log";
import { reportError } from "@/lib/notify/sentry";
import { answerWhatsApp, type IncomingWhatsApp } from "@/lib/shield/answer";
import { fetchTwilioMedia, verifyTwilio, whatsappEnabled } from "@/lib/shield/whatsapp";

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
  let raw: string;
  try {
    raw = await readTextLimited(req, MAX_WEBHOOK_BYTES);
  } catch (err) {
    if (err instanceof DomainError) return tooLargeResponse();
    throw err;
  }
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
        if (!(err instanceof DomainError)) runAfterResponse("shield-wa-report", () => reportError(err, { where: "route:shield.whatsapp" }));
        return err instanceof DomainError ? err.userMessage : "Sorry, Shield couldn't finish that check. Try again in a minute.";
      }),
      late,
    ]);
    return twiml(text);
  } finally {
    clearTimeout(timer);
  }
}

function reply(body: string, params: Record<string, string>, deadline: number): Promise<string> {
  const msg: IncomingWhatsApp = { from: params.From ?? "", body };
  if (Number(params.NumMedia ?? "0") > 0) {
    const url = params.MediaUrl0 ?? "";
    msg.media = { mimeType: params.MediaContentType0 ?? "", load: () => fetchTwilioMedia(url) };
  }
  return answerWhatsApp(msg, deadline);
}
