import { DomainError } from "@/lib/domain/errors";
import { EnvError } from "@/lib/env";
import { log } from "@/lib/log";
import { clientIp } from "@/lib/http/session";
import { reportError } from "@/lib/notify/sentry";
import { checkVendor } from "@/lib/shield/check";
import type { ShieldInput, ShieldResult } from "@/lib/shield/types";
import { API_VERSION, apiError, apiJson, readBodyText, requestIdFor } from "./http";
import { defaultLimiter, rateHeaders, takeRequest, type Limiter } from "./rate";
import { CheckRequest, MAX_BODY_BYTES, type CheckRequestT } from "./schema";

/** The parts of the check that tests replace, so the handler can be exercised without AI, a bank or a database. */
export type CheckDeps = {
  limiter: Limiter;
  check: (input: ShieldInput) => Promise<ShieldResult>;
};

const realDeps: CheckDeps = { limiter: defaultLimiter, check: (input) => checkVendor(input, "api") };

export function toShieldInput(b: CheckRequestT): ShieldInput {
  return { chatText: b.chatText?.trim() || undefined, accountNumber: b.accountNumber, bankCode: b.bankCode, bankName: b.bankName, vendorName: b.vendorName };
}

/** What the API returns for one check: the engine's result without the echoed chat, plus a link to the saved verdict. */
export function publicResult(r: ShieldResult, origin: string) {
  const { readText: _readText, ...rest } = r;
  return { ...rest, shareUrl: r.checkId ? `${origin}/shield/r/${r.checkId}` : null };
}

export async function handleCheck(req: Request, deps: CheckDeps = realDeps): Promise<Response> {
  const requestId = requestIdFor(req);
  try {
    const hit = await takeRequest(deps.limiter, clientIp(req));
    const rate = rateHeaders(hit);
    if (!hit.allowed) {
      return apiError(429, "rate_limited", `Too many checks from this address. Try again in ${hit.resetSeconds} seconds.`, requestId, { headers: rate });
    }

    const type = (req.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (type !== "application/json") {
      return apiError(415, "unsupported_media_type", "Send the body as JSON with the header Content-Type: application/json.", requestId, { headers: rate });
    }
    const raw = await readBodyText(req, MAX_BODY_BYTES);
    if (raw === null) {
      return apiError(413, "payload_too_large", `The request body can be at most ${MAX_BODY_BYTES} bytes.`, requestId, { headers: rate });
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return apiError(400, "invalid_json", "The request body is not valid JSON.", requestId, { headers: rate });
    }
    const body = CheckRequest.safeParse(parsed);
    if (!body.success) {
      return apiError(422, "invalid_request", "Some fields are missing or invalid.", requestId, {
        headers: rate,
        issues: body.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
    }

    const result = await deps.check(toShieldInput(body.data));
    return apiJson({ requestId, apiVersion: API_VERSION, result: publicResult(result, new URL(req.url).origin) }, 200, requestId, rate);
  } catch (err) {
    if (err instanceof DomainError && err.status < 500) return apiError(err.status, err.code, err.userMessage, requestId);
    if (err instanceof DomainError || err instanceof EnvError) {
      log.error({ err, requestId }, "shield api: service unavailable");
      return apiError(503, "service_unavailable", "The check is not available right now. Try again in a minute.", requestId);
    }
    log.error({ err, requestId }, "shield api: unhandled error");
    await reportError(err, { where: "route:shield.api.check", correlationId: requestId }).catch((e: unknown) => log.warn({ err: String(e) }, "shield api: error report failed"));
    return apiError(500, "internal_error", "Something went wrong on our side. Quote the request id if you contact us.", requestId);
  }
}
