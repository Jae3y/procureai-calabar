import { db } from "@/lib/db";
import { PRACTICE_ACCOUNT } from "./practice";
import { memoFor } from "./memo";
import { DomainError } from "@/lib/domain/errors";
import type { Signal } from "./types";

/**
 * The community scam-account registry. Anyone can report an account that scammed them; each reporter counts once per
 * account. A report stays "unconfirmed" until the owner reviews the evidence. Confirmed reports, or three or more
 * separate reporters, make Shield call the account a danger.
 */

/** Separate reporters needed before unconfirmed reports alone are treated as a danger. */
export const REPORTERS_FOR_DANGER = 3;

export type ReportInput = {
  accountNumber: string;
  bankName?: string | null;
  vendorName?: string;
  what: string;
  amountLostNaira?: number | null;
  channel: "web" | "whatsapp" | "ussd";
  reporterKey: string;
};

export function isNuban(s: string): boolean {
  return /^\d{10}$/.test(s);
}

/** Saves a report. A second report from the same person for the same account updates the first. */
export async function reportScamAccount(input: ReportInput): Promise<{ created: boolean }> {
  const accountNumber = input.accountNumber.replace(/[\s-]/g, "");
  if (!isNuban(accountNumber)) throw new DomainError("bad_account", "Enter the 10-digit account number the vendor gave you.", 400);
  if (accountNumber === PRACTICE_ACCOUNT.number) throw new DomainError("practice_account", "That is the practice account, so nothing was reported.", 400);
  const what = input.what.trim().slice(0, 600);
  if (what.length < 10) throw new DomainError("too_short", "Say briefly what happened (at least 10 characters).", 400);
  const data = {
    bankName: input.bankName?.trim().slice(0, 80) || null,
    vendorName: (input.vendorName ?? "").trim().slice(0, 120),
    what,
    amountLostNaira: input.amountLostNaira ?? null,
    channel: input.channel,
  };
  try {
    await db().scamReport.create({ data: { accountNumber, reporterKey: input.reporterKey, ...data } });
    return { created: true };
  } catch (err) {
    if (!(typeof err === "object" && err !== null && "code" in err && err.code === "P2002")) throw err;
    // Already reported by this person: keep one row, with their latest account of what happened. A reviewed report
    // keeps its status.
    await db().scamReport.update({ where: { accountNumber_reporterKey: { accountNumber, reporterKey: input.reporterKey } }, data });
    return { created: false };
  }
}

export type RegistryStatus = { confirmed: number; pending: number };

export async function registryStatus(accountNumber: string): Promise<RegistryStatus> {
  const rows = await db().scamReport.groupBy({ by: ["status"], where: { accountNumber, status: { in: ["CONFIRMED", "PENDING"] } }, _count: { _all: true } });
  const count = (s: string) => rows.find((r) => r.status === s)?._count._all ?? 0;
  return { confirmed: count("CONFIRMED"), pending: count("PENDING") };
}

/** Pure: what the registry says about an account, as a signal (or nothing). */
export function registrySignal(accountNumber: string, s: RegistryStatus): Signal | null {
  const masked = `${accountNumber.slice(0, 3)}••••${accountNumber.slice(-3)}`;
  if (s.confirmed > 0 || s.pending >= REPORTERS_FOR_DANGER) {
    const n = s.confirmed + s.pending;
    return {
      id: "reported_account",
      level: "danger",
      title: `Account ${masked} has been reported for scams`,
      detail: `${n} buyer${n === 1 ? " has" : "s have"} reported this account to ProcureAI Shield${s.confirmed ? `, and ${s.confirmed} report${s.confirmed === 1 ? " was" : "s were"} confirmed after review` : ""}.`,
      source: "registry",
    };
  }
  if (s.pending > 0) {
    return {
      id: "unconfirmed_reports",
      level: "warning",
      title: `Account ${masked} has an unconfirmed scam report`,
      detail: `${s.pending} buyer${s.pending === 1 ? " has" : "s have"} reported this account. The report${s.pending === 1 ? " hasn't" : "s haven't"} been reviewed yet.`,
      source: "registry",
    };
  }
  return null;
}

/** Owner review. */
export async function reviewReport(id: string, status: "CONFIRMED" | "REJECTED", note: string): Promise<void> {
  await db().scamReport.update({ where: { id }, data: { status, reviewNote: note.trim().slice(0, 300) || null, reviewedAt: new Date() } });
}

/** For the public stats strip and the README: what Shield has seen, never who. */
export async function shieldStats(): Promise<{ checks: number; highRisk: number; reportedAccounts: number }> {
  const [checks, highRisk, accounts] = await Promise.all([
    db().shieldCheck.count(),
    db().shieldCheck.count({ where: { level: "high_risk" } }),
    db().$queryRaw<Array<{ n: number }>>`SELECT count(DISTINCT "accountNumber")::int AS "n" FROM "ScamReport" WHERE "status" <> 'REJECTED'`,
  ]);
  return { checks, highRisk, reportedAccounts: accounts[0]?.n ?? 0 };
}

/** The same counts for the public page, at most 30 seconds old. */
export const recentShieldStats = memoFor(process.env.VITEST === "true" ? 0 : 30_000, shieldStats);
