import { reporterKeyForPhone } from "@/lib/crypto";
import { DomainError } from "@/lib/domain/errors";
import { env } from "@/lib/env";
import { runAfterResponse } from "@/lib/http/after";
import { MAX_WEBHOOK_BYTES, readTextLimited, tooLargeResponse } from "@/lib/http/body";
import { rateLimit } from "@/lib/http/rate-limit";
import { log } from "@/lib/log";
import { reportError } from "@/lib/notify/sentry";
import { answerWhatsApp, type IncomingWhatsApp } from "@/lib/shield/answer";
import { cloudEnabled, type CloudMessage, fetchCloudMedia, markReadTyping, messagesIn, sendCloudText, verifyCloud } from "@/lib/shield/whatsapp-cloud";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET: Meta's one-time check when the webhook URL is saved in the app dashboard. */
export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const token = env().WHATSAPP_CLOUD_VERIFY_TOKEN;
  if (q.get("hub.mode") === "subscribe" && token && q.get("hub.verify_token") === token) {
    return new Response(q.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("forbidden", { status: 403 });
}

/**
 * POST: Meta delivers messages here. Shield answers 200 at once (Meta retries slow webhooks) and replies with a
 * normal WhatsApp message after the response, so there is no 15 s limit as on Twilio.
 */
export async function POST(req: Request): Promise<Response> {
  if (!cloudEnabled()) return new Response("WhatsApp Cloud API is not set up", { status: 503 });
  let raw: string;
  try {
    raw = await readTextLimited(req, MAX_WEBHOOK_BYTES);
  } catch (err) {
    if (err instanceof DomainError) return tooLargeResponse();
    throw err;
  }
  if (!verifyCloud(raw, req.headers.get("x-hub-signature-256"))) {
    log.warn({}, "shield: WhatsApp Cloud webhook with a bad signature");
    return new Response("bad signature", { status: 403 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }
  for (const m of messagesIn(payload)) runAfterResponse("shield-wa-cloud", () => handle(m));
  return new Response("ok", { status: 200 });
}

async function handle(m: CloudMessage): Promise<void> {
  const from = `whatsapp:+${m.from}`;
  try {
    // Meta can deliver the same message twice; the message ID lets only the first through.
    await rateLimit(`shield-wa-cloud-msg:${m.id}`, 1, 86_400);
  } catch (err) {
    if (err instanceof DomainError && err.code === "rate_limited") return;
    throw err;
  }
  void markReadTyping(m.id).catch((err: unknown) => log.warn({ err: String(err) }, "shield: couldn't show typing"));

  let text: string;
  try {
    await rateLimit(`shield-wa:${reporterKeyForPhone("wa", from)}`, 20, 3_600);
    const msg: IncomingWhatsApp = { from, body: m.text?.body ?? m.image?.caption ?? "" };
    const file = m.image ?? m.audio;
    if (file) msg.media = { mimeType: file.mime_type, load: () => fetchCloudMedia(file.id) };
    else if (m.type !== "text") msg.media = { mimeType: m.type, load: () => Promise.reject(new Error("unsupported")) };
    text = await answerWhatsApp(msg);
  } catch (err) {
    log.error({ err: String(err) }, "shield: WhatsApp Cloud check failed");
    if (!(err instanceof DomainError)) await reportError(err, { where: "route:shield.whatsapp-cloud" });
    text = err instanceof DomainError ? (err.code === "rate_limited" ? "You've sent a lot of checks this hour. Try again a little later." : err.userMessage) : "Sorry, Shield couldn't finish that check. Try again in a minute.";
  }
  await sendCloudText(m.from, text);
}
