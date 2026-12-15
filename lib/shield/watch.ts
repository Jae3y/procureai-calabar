import { db } from "@/lib/db";
import { memoFor } from "./memo";
import type { SignalId } from "./types";

/**
 * "Scam watch": an honest, public picture of what Shield has actually stored. Every number is counted from the report
 * and check tables at request time. Nothing here is seeded or estimated. Rejected reports are never counted, and no
 * account number, reporter or free-text report ever leaves this file: only masked values and counts.
 */

/** How many recent checks are read when counting which tricks Shield finds. Keeps the query cheap and bounded. */
export const PATTERN_SAMPLE = 2_000;
/** Recent reports shown on the page. */
export const RECENT_LIMIT = 10;
const DAY_MS = 86_400_000;

/** Plain-English names for the tricks Shield looks for. Only these signals count as scam patterns. */
export const PATTERN_LABELS: Partial<Record<SignalId, string>> = {
  asks_for_otp_or_pin: "Asks for an OTP, PIN or password",
  full_payment_upfront: "Wants full payment before delivery",
  third_party_account: "Asks you to pay a different person's account",
  advance_fee: "Asks for a fee before the deal can go ahead",
  account_name_mismatch: "Account name does not match the vendor",
  account_not_found: "Account number not found at the bank",
  large_part_upfront: "Wants a large part of the money upfront",
  pressure_to_pay_now: "Pressure to pay right now",
  refuses_inspection: "Refuses inspection or a video call",
  price_far_below_market: "Price far below the market price",
};

export type WatchPattern = { id: string; label: string; checks: number; share: number };
export type WatchReport = {
  id: string;
  date: string;
  account: string;
  bank: string | null;
  vendor: string | null;
  channel: "web" | "whatsapp" | "ussd" | "other";
  status: "confirmed" | "unconfirmed";
  amountLostNaira: number | null;
};
export type WatchData = {
  generatedAt: string;
  reportedAccounts: number;
  confirmedAccounts: number;
  unconfirmedAccounts: number;
  totalReports: number;
  reportsLast30Days: number;
  /** Sum of the amounts reporters said they lost. Self-reported and not verified. */
  selfReportedLossNaira: number;
  totalChecks: number;
  highRiskChecks: number;
  patternSampleSize: number;
  patterns: WatchPattern[];
  recent: WatchReport[];
};

/** "0123456789" becomes "012••••789". Never returns the full number. */
export function maskAccount(accountNumber: string): string {
  const n = accountNumber.replace(/\D/g, "");
  if (n.length < 7) return "••••";
  return `${n.slice(0, 3)}••••${n.slice(-3)}`;
}

/** "Ada Stores Ltd" becomes "A•• S•••• L••": the first letter of each word only. */
export function maskName(name: string | null | undefined): string | null {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 4);
  if (words.length === 0) return null;
  return words.map((w) => `${Array.from(w)[0]}${"•".repeat(Math.min(Math.max(w.length - 1, 1), 4))}`).join(" ");
}

type SignalRow = { id?: unknown };

/** Pure: how many checks showed each known scam trick. A trick is counted once per check. */
export function countPatterns(rows: Array<{ signals: unknown }>): WatchPattern[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!Array.isArray(row.signals)) continue;
    const seen = new Set<string>();
    for (const s of row.signals as SignalRow[]) {
      if (typeof s?.id === "string" && s.id in PATTERN_LABELS) seen.add(s.id);
    }
    for (const id of seen) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([id, checks]) => ({ id, label: PATTERN_LABELS[id as SignalId] ?? id, checks, share: rows.length ? checks / rows.length : 0 }))
    .sort((a, b) => b.checks - a.checks || a.label.localeCompare(b.label));
}

function channelOf(c: string): WatchReport["channel"] {
  return c === "web" || c === "whatsapp" || c === "ussd" ? c : "other";
}

export async function buildWatch(now: Date = new Date()): Promise<WatchData> {
  const live = { status: { not: "REJECTED" as const } };
  const since = new Date(now.getTime() - 30 * DAY_MS);
  const [[reports], totalChecks, highRiskChecks, sample, recent, lost] = await Promise.all([
    db().$queryRaw<Array<{ reports: number; recent: number; accounts: number; confirmed: number }>>`
      SELECT count(*)::int AS "reports",
             count(*) FILTER (WHERE "createdAt" >= ${since})::int AS "recent",
             count(DISTINCT "accountNumber")::int AS "accounts",
             count(DISTINCT "accountNumber") FILTER (WHERE "status" = 'CONFIRMED')::int AS "confirmed"
      FROM "ScamReport" WHERE "status" <> 'REJECTED'`,
    db().shieldCheck.count(),
    db().shieldCheck.count({ where: { level: "high_risk" } }),
    db().shieldCheck.findMany({ orderBy: { createdAt: "desc" }, take: PATTERN_SAMPLE, select: { signals: true } }),
    db().scamReport.findMany({
      where: live,
      orderBy: { createdAt: "desc" },
      take: RECENT_LIMIT,
      select: { id: true, accountNumber: true, bankName: true, vendorName: true, channel: true, status: true, amountLostNaira: true, createdAt: true },
    }),
    db().scamReport.aggregate({ where: live, _sum: { amountLostNaira: true } }),
  ]);

  const accounts = reports?.accounts ?? 0;
  const confirmed = reports?.confirmed ?? 0;

  return {
    generatedAt: now.toISOString(),
    reportedAccounts: accounts,
    confirmedAccounts: confirmed,
    unconfirmedAccounts: accounts - confirmed,
    totalReports: reports?.reports ?? 0,
    reportsLast30Days: reports?.recent ?? 0,
    selfReportedLossNaira: lost._sum.amountLostNaira ?? 0,
    totalChecks,
    highRiskChecks,
    patternSampleSize: sample.length,
    patterns: countPatterns(sample),
    recent: recent.map((r) => ({
      id: r.id,
      date: r.createdAt.toISOString(),
      account: maskAccount(r.accountNumber),
      bank: r.bankName,
      vendor: maskName(r.vendorName),
      channel: channelOf(r.channel),
      status: r.status === "CONFIRMED" ? "confirmed" : "unconfirmed",
      amountLostNaira: r.amountLostNaira,
    })),
  };
}

/** The same numbers for public pages, at most 30 seconds old. */
export const recentWatch = memoFor(process.env.VITEST === "true" ? 0 : 30_000, () => buildWatch());
