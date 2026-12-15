import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";

/**
 * Shield on Meta's WhatsApp Cloud API: Meta posts each message to /api/shield/whatsapp-cloud and Shield replies with
 * a normal text message, which the Cloud API allows for 24 hours after the buyer writes. No middleman, no per-message fee
 * for replies inside that window. https://developers.facebook.com/docs/whatsapp/cloud-api
 */

export function cloudEnabled(): boolean {
  const e = env();
  return Boolean(e.WHATSAPP_CLOUD_TOKEN && e.WHATSAPP_CLOUD_PHONE_ID && e.WHATSAPP_CLOUD_APP_SECRET && e.WHATSAPP_CLOUD_VERIFY_TOKEN);
}

function graph(path: string): string {
  return `https://graph.facebook.com/${env().WHATSAPP_CLOUD_GRAPH_VERSION}/${path}`;
}

/** Meta signs the raw body: "sha256=" + hex HMAC-SHA256 keyed with the app secret. */
export function cloudSignature(appSecret: string, rawBody: string): string {
  return `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`;
}

export function verifyCloud(rawBody: string, header: string | null): boolean {
  const secret = env().WHATSAPP_CLOUD_APP_SECRET;
  if (!secret || !header) return false;
  return safeEqual(cloudSignature(secret, rawBody), header);
}

async function call(path: string, payload: unknown): Promise<void> {
  const res = await fetch(graph(path), {
    method: "POST",
    headers: { Authorization: `Bearer ${env().WHATSAPP_CLOUD_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`WhatsApp Cloud API ${path}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
}

/** Sends a text reply. `to` is the sender's number as Meta gave it (digits, no "+"). */
export async function sendCloudText(to: string, text: string): Promise<void> {
  await call(`${env().WHATSAPP_CLOUD_PHONE_ID}/messages`, { messaging_product: "whatsapp", to, type: "text", text: { body: text.slice(0, 4_000), preview_url: false } });
}

/** Marks the buyer's message read and shows "typing…" while Shield checks. */
export async function markReadTyping(messageId: string): Promise<void> {
  await call(`${env().WHATSAPP_CLOUD_PHONE_ID}/messages`, { messaging_product: "whatsapp", status: "read", message_id: messageId, typing_indicator: { type: "text" } });
}

/** Downloads a media file: Meta gives an ID, the ID gives a short-lived URL, and both need the token. */
export async function fetchCloudMedia(mediaId: string): Promise<{ bytes: Uint8Array }> {
  const auth = { Authorization: `Bearer ${env().WHATSAPP_CLOUD_TOKEN}` };
  const meta = await fetch(graph(encodeURIComponent(mediaId)), { headers: auth, signal: AbortSignal.timeout(15_000) });
  if (!meta.ok) throw new Error(`WhatsApp media lookup failed: HTTP ${meta.status}`);
  const { url } = (await meta.json()) as { url?: string };
  if (!url || !/^https:\/\/[a-z0-9.-]+\.(fbsbx|facebook|whatsapp)\.(com|net)\//.test(url)) throw new Error("WhatsApp media URL is not on Meta's servers");
  const file = await fetch(url, { headers: auth, signal: AbortSignal.timeout(20_000) });
  if (!file.ok) throw new Error(`WhatsApp media download failed: HTTP ${file.status}`);
  return { bytes: new Uint8Array(await file.arrayBuffer()) };
}

/** The parts of Meta's webhook payload Shield reads. */
export type CloudMessage = {
  id: string;
  from: string;
  type: string;
  text?: { body?: string };
  image?: { id: string; mime_type: string; caption?: string };
  audio?: { id: string; mime_type: string };
};

export function messagesIn(payload: unknown): CloudMessage[] {
  const out: CloudMessage[] = [];
  const entries = (payload as { entry?: Array<{ changes?: Array<{ value?: { messages?: CloudMessage[] } }> }> })?.entry ?? [];
  for (const e of entries) for (const c of e.changes ?? []) for (const m of c.value?.messages ?? []) if (m?.id && m?.from) out.push(m);
  return out;
}
