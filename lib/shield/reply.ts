import type { Signal, SignalId, VerdictLevel } from "./types";

/**
 * A polite message the buyer can send back, built from the warning signs that were found. Each line asks for the thing a
 * genuine vendor can easily give and a scammer usually cannot. Fixed wording chosen by signal id, so nothing a model or
 * the vendor wrote can end up in it.
 */

const ASKS: Partial<Record<SignalId, string>> = {
  full_payment_upfront: "I pay on delivery, after I have seen the goods. If that is not possible, let us use a payment that is held until I receive them.",
  large_part_upfront: "I would like to pay on delivery, after I have seen the goods, instead of paying a large part now.",
  third_party_account: "Please send an account in your own name or your business's registered name. I can't pay into another person's account.",
  account_name_mismatch: "The account name is different from the name you gave me. Please send an account in your business's name.",
  account_not_found: "The bank does not recognise the account number. Please confirm the number and the bank.",
  advance_fee: "This fee was not part of the price we agreed. Please send the official receipt, or take it out of the balance I pay on delivery.",
  refuses_inspection: "Please send your shop address so I can come and see the item, or show it to me on a video call today.",
  price_far_below_market: "The price is much lower than what others charge. Please tell me why, and send a photo of the item with today's date on paper beside it.",
  price_above_market: "I have seen this item for less. What is your best price?",
  pressure_to_pay_now: "I will pay once these are sorted. If another buyer takes it before then, that is fine.",
};

/** Order the questions are asked in. The "I'm in no hurry" line always closes the message. */
const ORDER: readonly SignalId[] = [
  "account_name_mismatch",
  "third_party_account",
  "account_not_found",
  "full_payment_upfront",
  "large_part_upfront",
  "advance_fee",
  "refuses_inspection",
  "price_far_below_market",
  "price_above_market",
];

/**
 * Null when no reply is the right answer: nothing was wrong, or the vendor asked for an OTP or uses a reported account,
 * and the buyer should stop talking to them.
 */
export function safeReply(level: VerdictLevel, signals: readonly Pick<Signal, "id">[]): string | null {
  if (level !== "high_risk" && level !== "caution") return null;
  const found = new Set(signals.map((s) => s.id));
  if (found.has("asks_for_otp_or_pin") || found.has("reported_account")) return null;
  // Asking twice for the same thing reads badly: the stronger signal covers the weaker one.
  if (found.has("full_payment_upfront")) found.delete("large_part_upfront");
  if (found.has("account_name_mismatch")) found.delete("third_party_account");
  const asks = ORDER.filter((id) => found.has(id)).map((id) => ASKS[id]!);
  if (asks.length === 0) return found.has("pressure_to_pay_now") ? "Thank you. I need a little time to check before I pay. If another buyer takes it before then, that is fine." : null;
  const lines = asks.length === 1 ? [asks[0]!] : asks.map((a, i) => `${i + 1}. ${a}`);
  return ["Hello, thank you. Before I pay:", ...lines, ...(found.has("pressure_to_pay_now") ? [ASKS.pressure_to_pay_now!] : [])].join("\n");
}
