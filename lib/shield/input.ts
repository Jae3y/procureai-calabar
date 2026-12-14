import { z } from "zod";
import { AUDIO_TYPES, IMAGE_TYPES, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from "@/lib/ai/media";
import { DomainError } from "@/lib/domain/errors";
import type { ShieldInput } from "./types";

/** What the web page sends: text fields, plus an optional screenshot and voice note as base64. */
export const CheckBody = z.object({
  chatText: z.string().max(8_000).default(""),
  accountNumber: z.string().trim().max(20).default(""),
  bankCode: z.string().trim().max(10).default(""),
  vendorName: z.string().trim().max(120).default(""),
  image: z.object({ type: z.string().max(40), base64: z.string().min(1).max(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8) }).nullish(),
  audio: z.object({ type: z.string().max(40), base64: z.string().min(1).max(Math.ceil((MAX_AUDIO_BYTES * 4) / 3) + 8), filename: z.string().max(80).default("voice-note.ogg") }).nullish(),
});

export type CheckBodyT = z.output<typeof CheckBody>;

/** Checks types and sizes, decodes the files, and refuses an empty check. */
export function toShieldInput(b: CheckBodyT): ShieldInput {
  const input: ShieldInput = {
    chatText: b.chatText.trim() || undefined,
    accountNumber: b.accountNumber.replace(/[\s-]/g, "") || undefined,
    bankCode: b.bankCode || undefined,
    vendorName: b.vendorName || undefined,
  };
  if (input.accountNumber && !/^\d{10}$/.test(input.accountNumber)) {
    throw new DomainError("bad_account", "A Nigerian account number has exactly 10 digits.", 400);
  }
  if (b.image) {
    const type = b.image.type.toLowerCase();
    if (!(IMAGE_TYPES as readonly string[]).includes(type)) throw new DomainError("bad_image", "Upload the screenshot as a PNG, JPEG or WebP image.", 400);
    const bytes = new Uint8Array(Buffer.from(b.image.base64, "base64"));
    if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) throw new DomainError("bad_image", "That screenshot is too large. Try a smaller one.", 400);
    input.image = { bytes, mimeType: type };
  }
  if (b.audio) {
    const type = b.audio.type.toLowerCase().split(";")[0]!;
    if (!(AUDIO_TYPES as readonly string[]).includes(type)) throw new DomainError("bad_audio", "Upload the voice note as an audio file (WhatsApp .opus/.ogg, .m4a, .mp3 or .wav).", 400);
    const bytes = new Uint8Array(Buffer.from(b.audio.base64, "base64"));
    if (bytes.length === 0 || bytes.length > MAX_AUDIO_BYTES) throw new DomainError("bad_audio", "That voice note is too long. Voice notes up to about 3 minutes work.", 400);
    input.audio = { bytes, mimeType: type, filename: b.audio.filename.replace(/[^\w.-]/g, "_") || "voice-note.ogg" };
  }
  if (!input.chatText && !input.image && !input.audio && !input.accountNumber) {
    throw new DomainError("empty", "Paste the vendor's chat, add a screenshot or voice note, or enter their account number.", 400);
  }
  return input;
}
