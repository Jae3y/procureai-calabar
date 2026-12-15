import { AUDIO_TYPES, IMAGE_TYPES, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from "@/lib/ai/media";
import { reporterKeyForPhone } from "@/lib/crypto";
import { env } from "@/lib/env";
import { checkVendor } from "./check";
import { reportScamAccount } from "./registry";
import type { ShieldInput } from "./types";
import { formatVerdict, HELP_TEXT, parseReport } from "./whatsapp";

/** A file attached to an incoming WhatsApp message. `load` downloads it only when Shield can use that type. */
export type IncomingMedia = { mimeType: string; load: () => Promise<{ bytes: Uint8Array }> };

export type IncomingWhatsApp = {
  /** The sender in Twilio's form, "whatsapp:+234…", whichever provider delivered it. */
  from: string;
  body: string;
  media?: IncomingMedia;
};

/**
 * The reply to one WhatsApp message, the same whichever provider carried it (Twilio or Meta's Cloud API).
 * `deadline` (epoch ms) caps the AI reader when the provider needs the answer by a fixed time.
 */
export async function answerWhatsApp(msg: IncomingWhatsApp, deadline?: number): Promise<string> {
  const body = msg.body.trim();
  if (!msg.media && (!body || /^(hi|hello|help|start|menu|hey)\b/i.test(body))) return HELP_TEXT;

  const report = parseReport(body);
  if (report) {
    const r = await reportScamAccount({ ...report, channel: "whatsapp", reporterKey: reporterKeyForPhone("wa", msg.from) });
    return r.created ? `Thank you. Account ${report.accountNumber} is now reported. Your report will warn the next person who checks it.` : `Thanks, your report on ${report.accountNumber} is updated.`;
  }

  const input: ShieldInput = { chatText: body || undefined, bankName: body || undefined };
  if (msg.media) {
    const type = msg.media.mimeType.toLowerCase().split(";")[0]!.trim();
    if ((IMAGE_TYPES as readonly string[]).includes(type)) {
      const { bytes } = await msg.media.load();
      if (bytes.length > MAX_IMAGE_BYTES * 3) return "That image is too large. Send a normal screenshot.";
      input.image = { bytes, mimeType: type };
    } else if ((AUDIO_TYPES as readonly string[]).includes(type)) {
      const { bytes } = await msg.media.load();
      if (bytes.length > MAX_AUDIO_BYTES) return "That voice note is too long. Voice notes up to about 3 minutes work.";
      input.audio = { bytes, mimeType: type, filename: type.includes("ogg") ? "voice-note.ogg" : "voice-note.m4a" };
    } else {
      return "I can read chat screenshots and voice notes. Send one of those, or paste the chat as text.";
    }
  }

  // Leave ~2 s after the AI for the bank lookup, registry and saving the check.
  const aiDeadlineMs = deadline ? Math.max(1_500, deadline - Date.now() - 2_000) : undefined;
  const result = await checkVendor(input, "whatsapp", { aiDeadlineMs });
  return formatVerdict(result, env().APP_BASE_URL.replace(/\/+$/, ""));
}
