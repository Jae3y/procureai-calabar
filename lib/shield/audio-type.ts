/**
 * What kind of audio a chosen file is. Browsers and file managers often label a WhatsApp voice note with nothing, with
 * "application/octet-stream" or with "audio/opus", so an unknown label falls back to the file's extension.
 * Safe for the browser: no server imports. The server still checks the result against its own list.
 */
const KNOWN = new Set(["audio/ogg", "audio/mpeg", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/wav", "audio/webm", "audio/amr", "audio/aac", "video/mp4"]);

const BY_EXTENSION: Record<string, string> = {
  opus: "audio/ogg",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  webm: "audio/webm",
  amr: "audio/amr",
  aac: "audio/aac",
};

export function audioTypeFor(reported: string, filename: string): string {
  const label = reported.toLowerCase().split(";")[0]!.trim();
  if (KNOWN.has(label)) return label;
  const extension = filename.toLowerCase().split(".").pop() ?? "";
  return BY_EXTENSION[extension] ?? label;
}
