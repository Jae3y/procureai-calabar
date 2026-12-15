import { reporterKeyForPhone, safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";
import { MAX_WEBHOOK_BYTES, readTextLimited, tooLargeResponse } from "@/lib/http/body";
import { rateLimit } from "@/lib/http/rate-limit";
import { checkVendor } from "@/lib/shield/check";
import { reportScamAccount } from "@/lib/shield/registry";
import { handleUssd } from "@/lib/shield/ussd-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function text(body: string): Response {
  return new Response(body, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

/**
 * POST /api/shield/ussd?key=…: Africa's Talking calls this on every USSD screen. It signs nothing, so the callback URL
 * carries USSD_CALLBACK_SECRET and anything without it is refused.
 */
export async function POST(req: Request): Promise<Response> {
  const secret = env().USSD_CALLBACK_SECRET;
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!secret || !safeEqual(key, secret)) return new Response("forbidden", { status: 403 });

  const fallback = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0]?.trim() || "unknown";
  let body: string;
  try {
    body = await readTextLimited(req, MAX_WEBHOOK_BYTES);
  } catch {
    return tooLargeResponse();
  }
  const reply = await handleUssd(body, fallback, {
    rateLimit,
    check: (input) => checkVendor(input, "ussd"),
    report: ({ accountNumber, reporterKey }) =>
      reportScamAccount({ accountNumber, what: "Reported as a scam account by USSD.", channel: "ussd", reporterKey }),
    reporterKey: (phone) => reporterKeyForPhone("ussd", phone),
  });
  return text(reply);
}
