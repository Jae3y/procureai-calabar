import { DomainError } from "@/lib/domain/errors";

/**
 * Reads a request body as text, refusing anything larger than `maxBytes`. The Content-Length header is checked first
 * (so an oversized upload is refused without being read), then the real length (the header can be absent or wrong).
 */
export async function readTextLimited(req: Request, maxBytes: number): Promise<string> {
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge();
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw tooLarge();
  return text;
}

function tooLarge(): DomainError {
  return new DomainError("payload_too_large", "That request is too large.", 413);
}

/** A response for the raw webhook routes (they do not go through route()), so an oversized body answers 413 rather than 500. */
export function tooLargeResponse(): Response {
  return new Response("payload too large", { status: 413, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

/** Largest body a raw webhook or USSD callback may send. Real ones are a few KB. */
export const MAX_WEBHOOK_BYTES = 64_000;
