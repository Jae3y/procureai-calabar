import { reporterKeyForPhone, safeEqual } from "@/lib/crypto";
import { DomainError } from "@/lib/domain/errors";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/http/rate-limit";
import { log } from "@/lib/log";
import { checkVendor } from "@/lib/shield/check";
import { reportScamAccount } from "@/lib/shield/registry";
import { ussdStep, ussdVerdict } from "@/lib/shield/ussd";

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

  const p = new URLSearchParams(await req.text());
  const phone = p.get("phoneNumber") ?? "";
  const step = ussdStep(p.get("text") ?? "");
  if (step.kind === "screen") return text(step.text);

  const who = reporterKeyForPhone("ussd", phone);
  try {
    await rateLimit(`shield-ussd:${who}`, 15, 3_600);
    if (step.kind === "report") {
      await reportScamAccount({ accountNumber: step.accountNumber, what: "Reported as a scam account by USSD.", channel: "ussd", reporterKey: who });
      return text(`END Thank you. Account ${step.accountNumber} is reported and will warn the next person who checks it.`);
    }
    const r = await checkVendor({ accountNumber: step.accountNumber, bankName: step.bankName }, "ussd");
    return text(ussdVerdict(r));
  } catch (err) {
    if (err instanceof DomainError) return text(`END ${err.userMessage}`.slice(0, 182));
    log.error({ err: String(err) }, "shield: USSD check failed");
    return text("END Shield couldn't finish that check. Try again shortly.");
  }
}
