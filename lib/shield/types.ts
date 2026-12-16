/**
 * ProcureAI Shield: checks a vendor before you pay them.
 *
 * One engine serves every channel (web page, public API, USSD). Each check produces Signals, and the verdict is computed
 * from them in code (verdict.ts). An AI model may help *find* signals in a messy chat, but every signal it reports must
 * quote words that really appear in the chat, and the model never decides the verdict.
 */

export type SignalLevel = "danger" | "warning" | "good" | "info";

export type SignalId =
  // Danger: a single one of these is enough to stop and not pay.
  | "asks_for_otp_or_pin"
  | "full_payment_upfront"
  | "third_party_account"
  | "advance_fee"
  | "account_name_mismatch"
  | "account_not_found"
  | "reported_account"
  // Warning: a reason to slow down and ask questions.
  | "large_part_upfront"
  | "pressure_to_pay_now"
  | "refuses_inspection"
  | "price_far_below_market"
  | "price_above_market"
  | "unconfirmed_reports"
  | "account_number_invalid"
  // Good: evidence in the vendor's favour. Never enough on its own to call a vendor safe.
  | "pay_on_delivery"
  | "account_name_matches"
  | "price_fair"
  // Info: a fact the buyer should see, that counts neither for nor against the vendor.
  | "account_owner_shown";

export type Signal = {
  id: SignalId;
  level: SignalLevel;
  /** One short sentence a buyer reads, in plain English. */
  title: string;
  /** Why it matters, or what was found. */
  detail: string;
  /** The words from the chat that triggered it, when the signal came from the chat. */
  evidence?: string;
  /** Exactly the words that matched, as written in the chat, so the page can mark them. Always part of `evidence`'s passage. */
  match?: string;
  /** Where the signal came from, shown so the verdict is explainable. */
  source: "chat" | "ai" | "bank" | "registry" | "prices" | "number";
};

export type VerdictLevel = "high_risk" | "caution" | "no_red_flags" | "not_enough_info";

export type Verdict = {
  level: VerdictLevel;
  /** 0–100, higher is riskier. Computed from the signals, never by a model. */
  riskScore: number;
  headline: string;
  signals: Signal[];
  /** What to do next, most important first. */
  advice: string[];
};

/** Everything a channel can hand the engine. All fields are optional; the engine checks what it is given. */
export type ShieldInput = {
  /** The vendor's chat, pasted or transcribed. */
  chatText?: string;
  /** A screenshot of the chat (already size-checked by the channel). */
  image?: { bytes: Uint8Array; mimeType: string };
  /** A voice note from the vendor. */
  audio?: { bytes: Uint8Array; mimeType: string; filename: string };
  /** The account the vendor asked to be paid into, if the buyer typed it separately. */
  accountNumber?: string;
  bankCode?: string;
  /** A bank name as people say it ("GTB", "Opay"), when there is no bank code. */
  bankName?: string;
  /** The business or person the vendor says they are. */
  vendorName?: string;
};

export type ShieldResult = Verdict & {
  /** The saved check, for a shareable verdict link. Null if it could not be saved. */
  checkId: string | null;
  /** What the engine read: the chat as typed, plus any screenshot or voice-note transcript. Not stored. */
  readText: string;
  account: { accountNumber: string; bankName: string | null; resolvedName: string | null } | null;
  price: { item: string; quotedNaira: number; medianNaira: number; unit: string; market: string; observedOn: string } | null;
  /** Which helpers actually ran, so the page can be honest about what was and wasn't checked. */
  checked: { ai: boolean; bank: boolean; registry: boolean; prices: boolean; screenshot: boolean; voiceNote: boolean };
};
