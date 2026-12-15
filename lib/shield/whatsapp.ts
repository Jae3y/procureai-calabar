import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import type { ShieldResult } from "./types";

/**
 * The Shield WhatsApp bot, over Twilio. A buyer forwards a vendor's message, screenshot or voice note to the bot and
 * gets the verdict back in the same chat. Commands: "report <account> <what happened>", "help".
 */

export function whatsappEnabled(): boolean {
  const e = env();
  return Boolean(e.TWILIO_ACCOUNT_SID && e.TWILIO_AUTH_TOKEN && e.TWILIO_WHATSAPP_FROM);
}

/**
 * Twilio's request signature: base64 HMAC-SHA1, keyed with the auth token, over the full webhook URL followed by every
 * POST parameter name and value, sorted by name. https://www.twilio.com/docs/usage/webhooks/webhooks-security
 */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, k) => acc + k + params[k], url);
  return createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

export function verifyTwilio(url: string, params: Record<string, string>, header: string | null): boolean {
  const token = env().TWILIO_AUTH_TOKEN;
  if (!token || !header) return false;
  return safeEqual(twilioSignature(token, url, params), header);
}

const ICON = { high_risk: "🔴", caution: "🟠", no_red_flags: "🟢", not_enough_info: "⚪" } as const;
const MARK = { danger: "❌", warning: "⚠️", good: "✅", info: "ℹ️" } as const;

/** The verdict as one WhatsApp message (under Twilio's 1,600-character limit). */
export function formatVerdict(r: ShieldResult, baseUrl: string): string {
  const lines = [`${ICON[r.level]} *${r.headline}*`];
  if (r.level !== "not_enough_info") lines.push(`Risk: ${r.riskScore}/100`);
  if (r.account?.resolvedName) lines.push(`Account ${r.account.accountNumber} belongs to *${r.account.resolvedName.toUpperCase()}*${r.account.bankName ? ` (${r.account.bankName})` : ""}`);
  if (r.signals.length) {
    lines.push("");
    for (const s of r.signals.slice(0, 6)) lines.push(`${MARK[s.level]} ${s.title}`);
  }
  if (r.advice.length) {
    lines.push("", "*What to do*");
    for (const a of r.advice.slice(0, 3)) lines.push(`• ${a}`);
  }
  if (r.checkId) lines.push("", `Share this warning: ${baseUrl}/shield/r/${r.checkId}`);
  if (r.account) lines.push(`Scammed by this account? Reply: report ${r.account.accountNumber} what happened`);
  return lines.join("\n").slice(0, 1_590);
}

export const HELP_TEXT = [
  "👋 *ProcureAI Shield* checks a vendor before you pay.",
  "",
  "Send me any of these:",
  "• the vendor's chat, copied and pasted",
  "• a screenshot of the chat",
  "• the vendor's voice note (forward it here)",
  "• their account number and bank, e.g. _0123456789 GTB_",
  "",
  "Already scammed? Reply: *report <account number> <what happened>*",
  "",
  "Shield doesn't keep your messages.",
].join("\n");

/** "report 0123456789 he collected 50k and blocked me" → the parts, or null when it isn't a report. */
export function parseReport(body: string): { accountNumber: string; what: string } | null {
  const m = /^\s*report\s+(\d[\d\s-]{8,14}\d)\s+(.{10,600})$/is.exec(body);
  if (!m) return null;
  const accountNumber = m[1]!.replace(/[\s-]/g, "");
  if (!/^\d{10}$/.test(accountNumber)) return null;
  return { accountNumber, what: m[2]!.trim() };
}

/** Downloads a media file Twilio received. Twilio requires the account's credentials to fetch it. */
export async function fetchTwilioMedia(url: string): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const e = env();
  if (!/^https:\/\/api\.twilio\.com\//.test(url)) throw new Error("media URL is not on api.twilio.com");
  const res = await fetch(url, {
    headers: { Authorization: `Basic ${Buffer.from(`${e.TWILIO_ACCOUNT_SID}:${e.TWILIO_AUTH_TOKEN}`).toString("base64")}` },
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Twilio media download failed: HTTP ${res.status}`);
  return { bytes: new Uint8Array(await res.arrayBuffer()), mimeType: (res.headers.get("content-type") ?? "").split(";")[0]!.trim() };
}

/** Sends a WhatsApp message through Twilio's API. */
export async function sendWhatsApp(to: string, body: string): Promise<void> {
  const e = env();
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(e.TWILIO_ACCOUNT_SID)}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${e.TWILIO_ACCOUNT_SID}:${e.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ From: e.TWILIO_WHATSAPP_FROM, To: to, Body: body }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    log.error({ status: res.status, body: (await res.text()).slice(0, 300) }, "shield: WhatsApp send failed");
    throw new Error(`Twilio send failed: HTTP ${res.status}`);
  }
}
