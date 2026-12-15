import { DomainError } from "@/lib/domain/errors";
import { log } from "@/lib/log";
import { ussdStep, ussdVerdict } from "./ussd";
import type { ShieldResult } from "./types";

/**
 * The work behind POST /api/shield/ussd, kept apart from the route so it can be tested without a database. Whatever
 * happens inside, the reply is one USSD screen that starts with CON or END and fits in USSD_MAX_CHARS.
 */

export const USSD_MAX_CHARS = 182;
/** A real USSD form post is a few hundred bytes. Anything bigger is not Africa's Talking. */
export const USSD_MAX_BODY_CHARS = 4_096;
/** The caller's session is waiting on a handset; give up on a slow bank lookup before it does. */
export const USSD_CHECK_DEADLINE_MS = 8_000;

export type UssdDeps = {
  rateLimit: (key: string, limit: number, windowSeconds: number) => Promise<void>;
  check: (input: { accountNumber: string; bankName: string }) => Promise<ShieldResult>;
  report: (input: { accountNumber: string; reporterKey: string }) => Promise<unknown>;
  reporterKey: (phone: string) => string;
  deadlineMs?: number;
};

/** Forces any reply into the USSD shape: a CON/END prefix and a length the handset can show. */
export function ussdScreen(body: string): string {
  const s = /^(CON|END) /.test(body) ? body : `END ${body}`;
  return s.length <= USSD_MAX_CHARS ? s : s.slice(0, USSD_MAX_CHARS).trimEnd();
}

function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DomainError("ussd_slow", "Shield is slow right now. Try again in a minute.", 504)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Who to rate-limit: the handset if the carrier sent it, else the session, so one missing field cannot lock everyone out. */
function callerId(p: URLSearchParams, fallback: string): string {
  return p.get("phoneNumber")?.trim() || p.get("sessionId")?.trim() || fallback;
}

export async function handleUssd(rawBody: string, fallbackCaller: string, deps: UssdDeps): Promise<string> {
  try {
    if (rawBody.length > USSD_MAX_BODY_CHARS) return ussdScreen("END That request was too long. Dial again to retry.");
    const p = new URLSearchParams(rawBody);
    const step = ussdStep((p.get("text") ?? "").trim());
    if (step.kind === "screen") return ussdScreen(step.text);

    const who = deps.reporterKey(callerId(p, fallbackCaller));
    await deps.rateLimit(`shield-ussd:${who}`, 15, 3_600);
    if (step.kind === "report") {
      await deps.report({ accountNumber: step.accountNumber, reporterKey: who });
      return ussdScreen(`END Thank you. Account ${step.accountNumber} is reported and will warn the next person who checks it.`);
    }
    const r = await withDeadline(deps.check({ accountNumber: step.accountNumber, bankName: step.bankName }), deps.deadlineMs ?? USSD_CHECK_DEADLINE_MS);
    return ussdScreen(ussdVerdict(r));
  } catch (err) {
    if (err instanceof DomainError) return ussdScreen(`END ${err.userMessage}`);
    log.error({ err: String(err) }, "shield: USSD check failed");
    return ussdScreen("END Shield couldn't finish that check. Try again shortly.");
  }
}
