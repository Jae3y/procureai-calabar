import { randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { sha256Hex } from "@/lib/crypto";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import type { SignalId, SignalLevel, VerdictLevel } from "./types";

/**
 * Shareable Shield verdicts.
 *
 * What a public link may show is decided here, by construction: every flag is fixed wording chosen by its signal id,
 * so nothing the buyer pasted, no account number, no account holder's name and no vendor name can reach the page. The
 * stored signal titles are never copied, because some of them quote a name or a number.
 */

export const SHARE_DAYS = 30;
const SHARE_ID = /^[A-Za-z0-9_-]{12}$/;
/** Links made before shared verdicts existed point at the saved check itself (a cuid). They are redacted the same way and age out the same way. */
const LEGACY_ID = /^[a-z0-9]{20,40}$/;

export const HEADLINES: Record<VerdictLevel, string> = {
  high_risk: "High risk: don't pay this vendor yet",
  caution: "Be careful: there are warning signs",
  no_red_flags: "No red flags found",
  not_enough_info: "Not enough to go on yet",
};

/** Fixed public wording per signal. A signal id missing here is left out of a shared verdict. */
const PUBLIC_TEXT: Record<SignalId, string> = {
  asks_for_otp_or_pin: "Asked for a code, PIN or card details",
  full_payment_upfront: "Wanted the full amount before delivery",
  third_party_account: "Asked for payment into someone else's account",
  advance_fee: "Asked for a fee before releasing the goods",
  account_name_mismatch: "The account name did not match the vendor's name",
  account_not_found: "The bank did not recognise the payment account",
  reported_account: "The payment account has been reported for scams",
  large_part_upfront: "Wanted a large part of the money before delivery",
  pressure_to_pay_now: "Pushed to pay quickly",
  refuses_inspection: "Would not let the buyer see the goods or the shop",
  price_far_below_market: "The price quoted is far below the usual market price",
  price_above_market: "The price quoted is well above the usual market price",
  unconfirmed_reports: "The payment account has an unconfirmed scam report",
  account_number_invalid: "The account number did not fit the bank it was given for",
  pay_on_delivery: "Offered payment on delivery",
  account_name_matches: "The account name matched the vendor's name",
  price_fair: "The price quoted is in line with the usual market price",
  account_owner_shown: "The account owner was checked with the bank",
};

const Level = z.enum(["danger", "warning", "good", "info"]);
const StoredSignals = z.array(z.object({ id: z.string(), level: Level }).passthrough());
const PublicFlags = z.array(z.object({ level: Level, text: z.string() }));
const PublicPrice = z.object({
  item: z.string(),
  quotedNaira: z.number(),
  medianNaira: z.number(),
  unit: z.string(),
  market: z.string(),
  observedOn: z.string(),
});

export type PublicFlag = { level: SignalLevel; text: string };
export type PublicPrice = z.infer<typeof PublicPrice>;
export type PublicVerdict = {
  id: string;
  level: VerdictLevel;
  riskScore: number;
  flags: PublicFlag[];
  price: PublicPrice | null;
  createdAt: Date;
  expiresAt: Date;
};

const isKnown = (id: string): id is SignalId => Object.hasOwn(PUBLIC_TEXT, id);

/** Turns stored signals into public flags. Only the id and level are read; the stored title is ignored on purpose. */
export function redactSignals(stored: unknown): PublicFlag[] {
  const parsed = StoredSignals.safeParse(stored);
  if (!parsed.success) return [];
  const flags: PublicFlag[] = [];
  for (const s of parsed.data) {
    if (isKnown(s.id)) flags.push({ level: s.level, text: PUBLIC_TEXT[s.id] });
  }
  return flags;
}

export function newShareId(): string {
  return randomBytes(9).toString("base64url");
}

function tokenHash(token: string): string {
  return sha256Hex(`shield-share:${token}`);
}

function expiry(from: Date): Date {
  return new Date(from.getTime() + SHARE_DAYS * 86_400_000);
}

export type CreatedShare = { id: string; path: string; expiresAt: Date; deleteToken: string | null };

/**
 * Makes (or finds) the public link for one saved check. A check has one link: asking again returns the same one, without
 * a delete token, because only the first sharer holds it.
 */
export async function createShare(checkId: string): Promise<CreatedShare> {
  const check = await db().shieldCheck.findUnique({ where: { id: checkId } });
  if (!check) throw new DomainError("not_found", "That check could not be found. Run the check again, then share it.", 404);
  const now = new Date();

  const existing = await db().sharedVerdict.findUnique({ where: { checkId } });
  if (existing && existing.expiresAt > now) return { id: existing.id, path: `/shield/r/${existing.id}`, expiresAt: existing.expiresAt, deleteToken: null };
  if (existing) await db().sharedVerdict.deleteMany({ where: { id: existing.id } });

  const price = PublicPrice.safeParse(check.price);
  const deleteToken = randomBytes(18).toString("base64url");
  const id = newShareId();
  const expiresAt = expiry(now);
  try {
    await db().sharedVerdict.create({
      data: {
        id,
        checkId,
        level: check.level,
        riskScore: check.riskScore,
        flags: redactSignals(check.signals),
        price: price.success ? price.data : undefined,
        deleteTokenHash: tokenHash(deleteToken),
        expiresAt,
      },
    });
  } catch (err) {
    // Two people sharing the same check at once: the loser returns the winner's link.
    const winner = await db().sharedVerdict.findUnique({ where: { checkId } });
    if (!winner) throw err;
    return { id: winner.id, path: `/shield/r/${winner.id}`, expiresAt: winner.expiresAt, deleteToken: null };
  }
  return { id, path: `/shield/r/${id}`, expiresAt, deleteToken };
}

/** Deletes a link early. The token must be the one returned when the link was made. */
export async function deleteShare(id: string, token: string): Promise<boolean> {
  if (!SHARE_ID.test(id)) return false;
  const row = await db().sharedVerdict.findUnique({ where: { id } });
  if (!row) return false;
  const given = Buffer.from(tokenHash(token));
  const stored = Buffer.from(row.deleteTokenHash);
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) return false;
  await db().sharedVerdict.deleteMany({ where: { id } });
  return true;
}

/** What the public page, the preview card and the image may show for a link, or null if it is gone or expired. */
export async function getPublicVerdict(id: string): Promise<PublicVerdict | null> {
  const now = new Date();
  if (SHARE_ID.test(id)) {
    const row = await db().sharedVerdict.findUnique({ where: { id } });
    if (!row || row.expiresAt <= now) return null;
    const flags = PublicFlags.safeParse(row.flags);
    const price = PublicPrice.safeParse(row.price);
    return {
      id,
      level: row.level as VerdictLevel,
      riskScore: row.riskScore,
      flags: flags.success ? flags.data : [],
      price: price.success ? price.data : null,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }
  if (!LEGACY_ID.test(id)) return null;
  const check = await db().shieldCheck.findUnique({ where: { id } });
  if (!check || expiry(check.createdAt) <= now) return null;
  const price = PublicPrice.safeParse(check.price);
  return {
    id,
    level: check.level as VerdictLevel,
    riskScore: check.riskScore,
    flags: redactSignals(check.signals),
    price: price.success ? price.data : null,
    createdAt: check.createdAt,
    expiresAt: expiry(check.createdAt),
  };
}

/** Removes expired links. Called from the worker's housekeeping pass. */
export async function pruneExpiredShares(batch: number): Promise<number> {
  return db().$executeRaw`
    DELETE FROM "SharedVerdict" WHERE "id" IN (
      SELECT "id" FROM "SharedVerdict" WHERE "expiresAt" < now() LIMIT ${batch})`;
}
