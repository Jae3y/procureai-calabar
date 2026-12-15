import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from "@/lib/ai/media";

/** Largest JSON body POST /api/shield/check accepts: 8,000 characters of chat, a screenshot and a voice note as base64, plus the JSON around them. */
export const SHIELD_CHECK_MAX_BODY_BYTES = Math.ceil(((MAX_IMAGE_BYTES + MAX_AUDIO_BYTES) * 4) / 3) + 64_000;
