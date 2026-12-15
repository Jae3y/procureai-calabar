import { randomUUID } from "node:crypto";

/** Response helpers shared by the public API routes: request ids, CORS and the one JSON error shape. */

export const API_VERSION = "v1";

export type ApiErrorCode =
  | "invalid_json"
  | "invalid_request"
  | "payload_too_large"
  | "unsupported_media_type"
  | "method_not_allowed"
  | "rate_limited"
  | "service_unavailable"
  | "internal_error";

export type ApiErrorBody = {
  error: { code: string; message: string; requestId: string; issues?: Array<{ path: string; message: string }> };
};

/** A caller's own id is kept when it is short and plain, so one id follows a request through their logs and ours. */
export function requestIdFor(req: Request): string {
  const given = req.headers.get("x-request-id")?.trim();
  return given && /^[A-Za-z0-9._-]{8,64}$/.test(given) ? given : `req_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

/** The API is public and sends no cookies, so any website may call it from a browser. */
export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Request-Id",
  "Access-Control-Expose-Headers": "X-Request-Id, RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, Retry-After",
  "Access-Control-Max-Age": "86400",
};

export function apiJson(body: unknown, status: number, requestId: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Request-Id": requestId, ...CORS_HEADERS, ...extra },
  });
}

export function apiError(
  status: number,
  code: ApiErrorCode | (string & {}),
  message: string,
  requestId: string,
  extra: { issues?: Array<{ path: string; message: string }>; headers?: Record<string, string> } = {},
): Response {
  const body: ApiErrorBody = { error: { code, message, requestId, ...(extra.issues ? { issues: extra.issues } : {}) } };
  return apiJson(body, status, requestId, extra.headers);
}

/** The answer to a browser's preflight question: no body, and the CORS headers say what is allowed. */
export function preflight(req: Request): Response {
  const requestId = requestIdFor(req);
  return new Response(null, { status: 204, headers: { "X-Request-Id": requestId, ...CORS_HEADERS } });
}

/**
 * Reads the body as text but stops as soon as it passes `max` bytes, so a huge upload is never held in memory.
 * Returns null when the body is too large.
 */
export async function readBodyText(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
