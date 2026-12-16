import type { Signal, SignalId, Verdict, VerdictLevel } from "./types";

/**
 * Turns signals into a verdict. Pure and deterministic: the same signals always give the same verdict, and no model is
 * involved. Shield never says a vendor is "safe": the best result is "no red flags found", because absence of evidence
 * is not proof.
 */

/** A chat shorter than this many characters is too little to clear a vendor on. */
export const ENOUGH_CHAT = 60;

/** Points per kind of signal. Shown on the page, so anyone can add up a score themselves. */
export const POINTS: Record<Signal["level"], number> = { danger: 35, warning: 12, good: -8, info: 0 };

const ADVICE: Partial<Record<SignalId, string>> = {
  asks_for_otp_or_pin: "Stop the conversation. Never share an OTP, PIN, BVN or card details with anyone.",
  full_payment_upfront: "Don't pay the full amount upfront. Offer payment on delivery, or pay through a held payment like ProcureAI's.",
  third_party_account: "Only pay into an account in the business's own name. Ask why they can't receive money themselves.",
  advance_fee: "Refuse any new fee that appears after you agree a price. Real vendors include delivery and clearance in the quote.",
  account_name_mismatch: "The account belongs to someone other than the vendor. Ask for an account in the business's name before paying anything.",
  account_not_found: "The bank doesn't recognise that account number. Ask the vendor to confirm it, and check the bank.",
  reported_account: "Other buyers have reported this account. Don't pay it.",
  large_part_upfront: "Try to agree payment on delivery, or a smaller deposit. Pay through a held payment if you can.",
  pressure_to_pay_now: "Take your time. Check the vendor properly before paying, whatever they say about other buyers.",
  refuses_inspection: "Ask to see the goods, a video call of the stock, or a shop address you can visit.",
  price_far_below_market: "A price far below the market is often bait. Ask why it is so cheap before paying anything.",
  price_above_market: "This price is above what the same item usually costs. Negotiate, or compare other vendors.",
  account_number_invalid: "Check the number and the bank with the vendor, character by character. Don't pay until the bank shows you a name.",
  unconfirmed_reports: "Someone has reported this account, but the report is not confirmed yet. Be careful.",
};

const HEADLINES: Record<VerdictLevel, string> = {
  high_risk: "High risk: don't pay this vendor yet",
  caution: "Be careful: there are warning signs",
  no_red_flags: "No red flags found",
  not_enough_info: "Not enough to go on yet",
};

const ORDER: Record<Signal["level"], number> = { danger: 0, warning: 1, good: 2, info: 3 };

/** `unchecked` is set when the buyer gave an account that the bank could not be asked about. */
export function decide(signals: Signal[], enoughToJudge: boolean, unchecked?: { bankName: string | null }): Verdict {
  const sorted = [...signals].sort((a, b) => ORDER[a.level] - ORDER[b.level]);
  const raw = sorted.reduce((sum, s) => sum + POINTS[s.level], 0);
  const riskScore = Math.max(0, Math.min(100, raw));
  const dangers = sorted.filter((s) => s.level === "danger").length;
  const warnings = sorted.filter((s) => s.level === "warning").length;

  let level: VerdictLevel;
  if (dangers > 0) level = "high_risk";
  else if (warnings > 0) level = "caution";
  else if (enoughToJudge) level = "no_red_flags";
  else level = "not_enough_info";

  const advice = sorted.map((s) => ADVICE[s.id]).filter((a): a is string => Boolean(a));
  if (level === "no_red_flags") {
    advice.push("Still pay only into an account in the business's own name, and prefer payment on delivery.");
  }
  const bankSkipped = level === "not_enough_info" && Boolean(unchecked);
  if (bankSkipped) {
    advice.push(
      unchecked!.bankName
        ? "The bank's name check isn't available right now. Ask the vendor for the account name, and make sure it matches the business before you pay."
        : "Choose the vendor's bank so Shield can check whose name is on the account.",
    );
  } else if (level === "not_enough_info") {
    advice.push("Paste more of the chat, add a screenshot or voice note, or enter the account number the vendor gave you.");
  }
  if (level !== "no_red_flags" || dangers + warnings === 0) {
    advice.push("To pay a vendor you don't know safely, use ProcureAI: your money is held until the goods arrive.");
  }

  const headline = bankSkipped ? "We couldn't check this account with the bank right now" : HEADLINES[level];

  return { level, riskScore, headline, signals: sorted, advice: [...new Set(advice)] };
}
