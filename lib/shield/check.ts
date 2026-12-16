import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { rateLimit } from "@/lib/http/rate-limit";
import { DomainError } from "@/lib/domain/errors";
import { matchAccountOwner } from "@/lib/domain/matching";
import { isProviderError, payments, providerFor } from "@/lib/payments";
import { AiUnavailableError } from "@/lib/ai/client";
import { readChatScreenshot, transcribeVoiceNote, voiceNotesEnabled } from "@/lib/ai/media";
import { readChatWithAi } from "./ai";
import { assessChat } from "./assess";
import { expiringMap } from "./memo";
import { findAccountNumbers, findBankHint } from "./patterns";
import { fitsBank } from "./nuban";
import { PRACTICE_ACCOUNT } from "./practice";
import { registrySignal, registryStatus } from "./registry";
import { decide, ENOUGH_CHAT } from "./verdict";
import type { ShieldInput, ShieldResult, Signal } from "./types";

/**
 * The one entry point every Shield channel calls. Order of work:
 *  1. Turn a screenshot or voice note into text (AI transcribes only).
 *  2. Scan the text with the fixed scam patterns (always runs).
 *  3. Let the AI find tactics the patterns missed, fenced to words really in the chat.
 *  4. Look up the payout account: the community registry, then the bank's name for it.
 *  5. Compare the quoted price with the Fair Price Index (published, dated prices; see data/calabar-prices.json).
 *  6. Decide the verdict in code from all the signals.
 * A failing helper never fails the check: it is marked as not checked, and the page says so.
 */

export type BankDirectory = () => Promise<Array<{ name: string; code: string }>>;

/** The longest a check waits for the AI reader. After this the fixed rules answer alone, and the page says so. */
const AI_DEADLINE_MS = 20_000;

/**
 * The account holder's name, as the bank gave it, kept in this server's memory for an hour. Checking the same account again
 * then costs no bank lookup. Names are never written to the database.
 */
const ownerNames = expiringMap<string>(3_600_000, 500);

let bankCache: { at: number; banks: Array<{ name: string; code: string }> } | null = null;

async function bankList(): Promise<Array<{ name: string; code: string }>> {
  if (bankCache && Date.now() - bankCache.at < 6 * 3_600_000) return bankCache.banks;
  const { banks } = await resolver()!.banks();
  bankCache = { at: Date.now(), banks };
  return banks;
}

function resolver() {
  const e = env();
  if (e.PAYSTACK_SECRET_KEY && process.env.VITEST !== "true") return providerFor("paystack");
  const p = payments();
  if (p.identitySimulated || e.KORA_BASE_URL.startsWith("http://127.0.0.1:1")) return null;
  return p;
}

async function takeShieldLookup(): Promise<boolean> {
  const cap = env().SHIELD_BANK_LOOKUPS_PER_DAY;
  if (cap <= 0) return false;
  try {
    await rateLimit("shield:bank-budget", cap, 86_400);
    return true;
  } catch (err) {
    if (err instanceof DomainError && err.code === "rate_limited") return false;
    throw err;
  }
}

type BankOutcome = { signal: Signal | null; bankName: string | null; resolvedName: string | null; checked: boolean };

/** Resolves the account's name at the bank and compares it with the vendor's name. */
async function checkBank(accountNumber: string, bankCode: string | undefined, bankHint: RegExp | null, vendorName: string | null): Promise<BankOutcome> {
  const none: BankOutcome = { signal: null, bankName: null, resolvedName: null, checked: false };
  const r = resolver();
  if (!r) return none;
  let code = bankCode ?? null;
  let bankName: string | null = null;
  try {
    const banks = await bankList();
    if (code) bankName = banks.find((b) => b.code === code)?.name ?? null;
    else if (bankHint) {
      const hit = banks.find((b) => bankHint.test(b.name));
      code = hit?.code ?? null;
      bankName = hit?.name ?? null;
    }
  } catch (err) {
    log.warn({ err: String(err) }, "shield: bank list unavailable");
    return none;
  }
  if (accountNumber === PRACTICE_ACCOUNT.number && env().PAYSTACK_SECRET_KEY?.startsWith("sk_test_")) {
    code = PRACTICE_ACCOUNT.bankCode;
    bankName = PRACTICE_ACCOUNT.bankName;
  }
  if (!code) return none; // the chat doesn't say which bank: nothing to look up
  const key = `${code}:${accountNumber}`;
  const known = ownerNames.get(key);
  if (!known && !(await takeShieldLookup())) return withoutTheBank(accountNumber, code, bankName);
  try {
    const resolvedName = known ?? ((await r.verifyBankAccount({ accountNumber, bankCode: code, consent: true })).data.accountName.trim() || null);
    if (resolvedName && !known) ownerNames.set(key, resolvedName);
    if (!resolvedName) return { ...none, bankName, checked: true, signal: notFound(bankName) };
    if (!vendorName) {
      return {
        bankName,
        resolvedName,
        checked: true,
        signal: {
          id: "account_owner_shown",
          level: "info",
          title: `The bank says this account belongs to ${resolvedName.toUpperCase()}`,
          detail: "Make sure that is the business or person you think you are paying. If the vendor uses a different name, ask why.",
          source: "bank",
        },
      };
    }
    const m = matchAccountOwner(resolvedName, vendorName, vendorName);
    return {
      bankName,
      resolvedName,
      checked: true,
      signal:
        m.verdict === "VERIFIED"
          ? { id: "account_name_matches", level: "good", title: `The account name matches ${vendorName}`, detail: `The bank says this account belongs to ${resolvedName.toUpperCase()}.`, source: "bank" }
          : {
              id: "account_name_mismatch",
              level: "danger",
              title: `The account isn't in ${vendorName}'s name`,
              detail: `The bank says this account belongs to ${resolvedName.toUpperCase()}, not ${vendorName}.`,
              source: "bank",
            },
    };
  } catch (err) {
    if (!isProviderError(err)) throw err;
    if ((err.kind === "not_found" || (err.kind === "validation" && /account/i.test(err.message))) && !/bank code|limit|test/i.test(err.message)) {
      return { ...none, bankName, checked: true, signal: notFound(bankName) };
    }
    log.warn({ kind: err.kind, err: err.message }, "shield: bank lookup unavailable");
    return withoutTheBank(accountNumber, code, bankName);
  }
}

/** The bank could not be asked. The number's own check digit can still show that it can't be an account at that bank. */
function withoutTheBank(accountNumber: string, bankCode: string, bankName: string | null): BankOutcome {
  const unasked: BankOutcome = { signal: null, bankName, resolvedName: null, checked: false };
  if (fitsBank(accountNumber, bankCode) !== false) return unasked;
  return {
    ...unasked,
    signal: {
      id: "account_number_invalid",
      level: "warning",
      title: `This isn't a valid ${bankName ?? "bank"} account number`,
      detail: "The last digit of a Nigerian account number is worked out from the bank and the other nine digits. This one doesn't fit, so it is mistyped, made up, or from another bank.",
      source: "number",
    },
  };
}

function notFound(bankName: string | null): Signal {
  return {
    id: "account_not_found",
    level: "danger",
    title: "The bank doesn't recognise this account",
    detail: `No account with this number was found${bankName ? ` at ${bankName}` : ""}. It may be mistyped, or invented.`,
    source: "bank",
  };
}

export async function checkVendor(input: ShieldInput, channel: "web" | "whatsapp" | "ussd" | "api", opts: { aiDeadlineMs?: number } = {}): Promise<ShieldResult> {
  const checked = { ai: false, bank: false, registry: false, prices: false, screenshot: false, voiceNote: false };
  const parts: string[] = [];
  if (input.chatText?.trim()) parts.push(input.chatText.trim().slice(0, 8_000));

  if (input.image) {
    try {
      const t = await readChatScreenshot(input.image.bytes, input.image.mimeType);
      if (t) parts.push(t);
      checked.screenshot = true;
    } catch (err) {
      if (!(err instanceof AiUnavailableError)) throw err;
      log.warn({ err: err.message }, "shield: screenshot not read");
    }
  }
  if (input.audio) {
    if (!voiceNotesEnabled()) throw new DomainError("voice_off", "Voice notes can't be checked right now. Paste the chat as text instead.", 503);
    try {
      const t = await transcribeVoiceNote(input.audio.bytes, input.audio.mimeType, input.audio.filename);
      if (t) parts.push(`Vendor (voice note): ${t}`);
      checked.voiceNote = true;
    } catch (err) {
      if (!(err instanceof AiUnavailableError)) throw err;
      log.warn({ err: err.message }, "shield: voice note not transcribed");
    }
  }
  const text = parts.join("\n");

  const ai = await readChatWithAi(text, opts.aiDeadlineMs ?? AI_DEADLINE_MS);
  checked.ai = ai !== null;
  const { signals, price } = assessChat(text, ai);
  checked.prices = price !== null;
  const vendorName = input.vendorName?.trim() || ai?.vendorName || null;

  // The payout account: typed separately, or the first one written in the chat.
  const typed = input.accountNumber?.replace(/[\s-]/g, "");
  const accountNumber = typed && /^\d{10}$/.test(typed) ? typed : findAccountNumbers(text)[0];
  let account: ShieldResult["account"] = null;
  if (accountNumber) {
    try {
      const reg = registrySignal(accountNumber, await registryStatus(accountNumber));
      if (reg) signals.push(reg);
      checked.registry = true;
    } catch (err) {
      log.warn({ err: String(err) }, "shield: registry unavailable");
    }
    const bank = await checkBank(accountNumber, input.bankCode, findBankHint(text) ?? (input.bankName ? findBankHint(input.bankName) : null), vendorName);
    checked.bank = bank.checked;
    if (bank.signal) signals.push(bank.signal);
    account = { accountNumber, bankName: bank.bankName, resolvedName: bank.resolvedName };
  }

  // Clearing a vendor needs more than silence from the fixed rules: the AI must have read a real conversation, or the
  // bank must have checked the account. Without either, the answer is "not enough to go on", never "no red flags".
  const enough = (checked.ai && text.length >= ENOUGH_CHAT) || checked.bank;
  const verdict = decide(signals, enough, account && !checked.bank ? { bankName: account.bankName } : undefined);

  let checkId: string | null = null;
  try {
    ({ id: checkId } = await db().shieldCheck.create({
      data: { channel, level: verdict.level, riskScore: verdict.riskScore, signals: verdict.signals.map((s) => ({ id: s.id, level: s.level, title: s.title })), price: price ?? undefined },
      select: { id: true },
    }));
  } catch (err) {
    log.warn({ err: String(err) }, "shield: check not saved");
  }

  return { ...verdict, checkId, readText: text, account, price, checked };
}
