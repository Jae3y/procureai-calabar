import type { Signal, SignalId } from "./types";

/**
 * Deterministic scam patterns, matched against the vendor's chat. These run on every check, with or without an AI
 * provider, so Shield never goes blind when a model is down.
 *
 * Vendors in Calabar write in English, Pidgin and a mix of both, often without punctuation. The patterns cover the
 * common forms of each tactic in all three. What the buyer reads back is always plain English.
 */

type Pattern = { id: SignalId; re: RegExp };

const P = (id: SignalId, re: RegExp): Pattern => ({ id, re });

export const PATTERNS: readonly Pattern[] = [
  // Asking for one-time codes, PINs, BVN or card details. No genuine vendor ever needs these.
  P("asks_for_otp_or_pin", /\b(otp|one[- ]time (pass)?code|token)\b.{0,40}\b(send|give|forward|tell|share|read)\b|\b(send|give|forward|tell|share|read)\b.{0,40}\b(otp|one[- ]time (pass)?code)\b/i),
  P("asks_for_otp_or_pin", /\b(send|give|forward|tell|share)\b.{0,30}\b(your )?(atm |card )?(pin|bvn|cvv|card (number|details))\b/i),
  P("asks_for_otp_or_pin", /\bcode (wey|wen|which|that) (dem|them|they|the bank) (send|sent)\b/i),

  // Full payment before delivery.
  P("full_payment_upfront", /\b(full|complete|total|100\s?%)\s*(payment|pay|amount|money)\b.{0,40}\b(before|first|upfront|up front|in advance)\b/i),
  P("full_payment_upfront", /\b(pay|send|transfer)\s+(the\s+)?(full|complete|total|whole|all the)\s+(money|amount|payment)\b/i),
  P("full_payment_upfront", /\b(pay|send|transfer)\s+(the\s+)?(money\s+)?first\b.{0,40}\b(before|then)\b.{0,30}\b(i|we|go)\b.{0,15}\b(send|ship|deliver|dispatch|bring)\b/i),
  P("full_payment_upfront", /\bno (pay|payment) on delivery\b|\bwe don'?t do (pay(ment)? on delivery|pod)\b|\bi no (dey )?do (pay(ment)? on delivery|pod)\b/i),
  P("full_payment_upfront", /\bmake you (pay|send( the)? money) first\b/i),

  // Paying into someone else's account.
  P("third_party_account", /\b(my|our)\s+(sister|brother|wife|husband|mum|mother|dad|father|cousin|friend|manager|boss|madam|oga|accountant|partner|pa|aunty|uncle)('?s)?\s+(account|acct|acc|number)\b/i),
  P("third_party_account", /\b(account|acct)\b.{0,30}\b(is|dey|get)\b.{0,15}\b(issue|problem|restricted|blocked|frozen|wahala|pnd|post no debit)\b/i),
  P("third_party_account", /\b(use|pay (in)?to|send (it )?to)\s+this\s+(other|second|new)\s+(account|acct|number)\b/i),

  // Fees invented after the deal: clearance, customs, waybill "before release".
  P("advance_fee", /\b(clearance|customs|release|activation|insurance|registration|processing|tax|vat|duty|waybill|dispatch|logistics)\s+(fee|charge|money)\b.{0,50}\b(before|first|to (release|send|clear|deliver)|then)\b/i),
  P("advance_fee", /\b(pay|send)\b.{0,25}\b(clearance|customs|release|activation|insurance)\b/i),

  // Half or more before delivery.
  P("large_part_upfront", /\b(send|pay|transfer|drop)\s+(me\s+)?(half|50\s?%|part|some|deposit|small)\b.{0,25}\b(now|first|before|upfront|make i|so i)\b/i),
  P("large_part_upfront", /\b(half|50\s?%|60\s?%|70\s?%|75\s?%|80\s?%)\s*(payment|pay|of the (money|amount))?\s*(now|first|before|upfront|up front|in advance)\b/i),
  P("large_part_upfront", /\bbalance\s+(on|after|when|for)\s+(delivery|you (receive|collect|get))\b/i),

  // Pressure to pay now.
  P("pressure_to_pay_now", /\b(today only|only today|last day|ends today|offer ends|promo ends|before (it|price) (finish|increase|go up)|price (go|will) (increase|go up))\b/i),
  P("pressure_to_pay_now", /\b(only one|last one|one (remain|left)|e remain (only )?one|remaining one)\b/i),
  P("pressure_to_pay_now", /\b(many|plenty|other|another|two|three|\d+)( other)? (people|customers|buyers) (don |dey |are |don dey )*(ask|asking|waiting|want|interested|book)\b/i),
  P("pressure_to_pay_now", /\b(pay|send|transfer)\b.{0,20}\b(now now|right now|immediately|asap|fast fast|quick)\b/i),
  P("pressure_to_pay_now", /\b(driver|rider|dispatch|bike man|waybill)\b.{0,30}\b(waiting|dey wait|is here|don come|on (the|his) way)\b/i),

  // Refusing inspection or pickup.
  P("refuses_inspection", /\bno (inspection|pick ?up|pickup|viewing|visit)\b|\b(i|we) (don'?t|do not|no dey) (do|allow) (inspection|pick ?up|pickup|viewing|visit)\b/i),
  P("refuses_inspection", /\b(you )?(can'?t|cannot|no fit) (come|see|inspect|visit|check)\b.{0,25}\b(shop|store|warehouse|office|goods|item|place)\b/i),
  P("refuses_inspection", /\b(we|i) (no get|don'?t have|do not have) (a )?(physical )?(shop|store|office)\b/i),

  // In the vendor's favour.
  P("pay_on_delivery", /\b(pay(ment)?|pay me) (on|after|when you (receive|see|collect|get))\s*(delivery|it|am|the (goods|item|order))?\b|\bpod\b|\bpay when (e|it) reach\b/i),
];

const TITLES: Partial<Record<SignalId, { title: string; detail: string; level: Signal["level"] }>> = {
  asks_for_otp_or_pin: {
    level: "danger",
    title: "Asks for a code, PIN or card details",
    detail: "No real vendor needs your OTP, PIN, BVN or card details to sell to you. Anyone who asks is trying to take money from your account.",
  },
  full_payment_upfront: {
    level: "danger",
    title: "Wants the full amount before delivery",
    detail: "Paying everything upfront to a vendor you haven't bought from before leaves you with no protection if the goods never come.",
  },
  third_party_account: {
    level: "danger",
    title: "Wants payment into someone else's account",
    detail: "\"Use my sister's account\" or \"my account has an issue\" is a classic way to hide who receives the money. Pay only into an account in the business's own name.",
  },
  advance_fee: {
    level: "danger",
    title: "Adds a fee before releasing the goods",
    detail: "Clearance, customs or release fees that appear after you agree a price are the most common way a fake vendor collects twice.",
  },
  large_part_upfront: {
    level: "warning",
    title: "Wants a large part of the money before delivery",
    detail: "Half upfront is common, but it means you lose that half if the vendor disappears. Ask for pay on delivery, or use a held payment.",
  },
  pressure_to_pay_now: {
    level: "warning",
    title: "Pushes you to pay quickly",
    detail: "\"Last one\", \"other buyers are waiting\" or \"the rider is waiting\" are there to stop you checking. A real vendor can wait an hour.",
  },
  refuses_inspection: {
    level: "warning",
    title: "Won't let you see the goods or the shop",
    detail: "A vendor with real stock usually lets you inspect it or pick it up. Refusing both is a warning sign.",
  },
  pay_on_delivery: {
    level: "good",
    title: "Offers payment on delivery",
    detail: "You can see the goods before you pay. Still check them carefully before handing over the money.",
  },
};

export function describe(id: SignalId): { title: string; detail: string; level: Signal["level"] } {
  const t = TITLES[id];
  if (!t) throw new Error(`no description for chat signal ${id}`);
  return t;
}

/** A short window of the chat around a match, so the buyer sees exactly which words triggered a signal. */
export function evidenceAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 20);
  const end = Math.min(text.length, index + length + 20);
  const clip = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${clip}${end < text.length ? "…" : ""}`;
}

/** Runs every pattern over the chat. One signal per id: the first match wins. */
export function scanChat(text: string): Signal[] {
  const found = new Map<SignalId, Signal>();
  if (!text.trim()) return [];
  for (const { id, re } of PATTERNS) {
    if (found.has(id)) continue;
    const m = re.exec(text);
    if (!m) continue;
    const d = describe(id);
    found.set(id, { id, level: d.level, title: d.title, detail: d.detail, evidence: evidenceAround(text, m.index, m[0].length), source: "chat" });
  }
  // "Pay on delivery" said in the same chat as a demand for full payment upfront ("no pay on delivery") is not in the
  // vendor's favour: the danger signal already covers it.
  if (found.has("full_payment_upfront")) found.delete("pay_on_delivery");
  return [...found.values()];
}

/** Nigerian bank account numbers (NUBAN) are exactly ten digits. Spaces and dashes inside are allowed. */
export function findAccountNumbers(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?<!\d)(\d[\d\s-]{8,14}\d)(?!\d)/g)) {
    const digits = m[1]!.replace(/[\s-]/g, "");
    if (digits.length !== 10) continue;
    // A Nigerian mobile number without the leading 0 (e.g. 8031234567) is also ten digits. Skip numbers that are
    // written as part of a phone number: preceded by +234 or 234.
    const before = text.slice(Math.max(0, m.index! - 4), m.index!);
    if (/234\s?$/.test(before) || /\+$/.test(before)) continue;
    out.add(digits);
  }
  return [...out];
}

/** Common short names buyers and vendors use for Nigerian banks, mapped to words found in the official bank name. */
export const BANK_ALIASES: ReadonlyArray<{ alias: RegExp; matches: RegExp }> = [
  { alias: /\b(gtb|gt ?bank|guaranty trust|gtco)\b/i, matches: /guaranty/i },
  { alias: /\b(first ?bank|fbn)\b/i, matches: /first bank/i },
  { alias: /\buba\b|\bunited bank for africa\b/i, matches: /united bank for africa/i },
  { alias: /\bzenith\b/i, matches: /zenith/i },
  { alias: /\baccess\b/i, matches: /^access bank$|access bank \(/i },
  { alias: /\bopay\b|\bpaycom\b/i, matches: /opay|paycom/i },
  { alias: /\bmoniepoint\b/i, matches: /moniepoint/i },
  { alias: /\bpalm ?pay\b/i, matches: /palmpay/i },
  { alias: /\bkuda\b/i, matches: /kuda/i },
  { alias: /\bwema\b|\balat\b/i, matches: /wema/i },
  { alias: /\bfidelity\b/i, matches: /fidelity/i },
  { alias: /\bunion bank\b/i, matches: /union bank/i },
  { alias: /\bsterling\b/i, matches: /sterling/i },
  { alias: /\bfcmb\b|\bfirst city\b/i, matches: /first city monument/i },
  { alias: /\becobank\b/i, matches: /ecobank/i },
  { alias: /\bstanbic\b/i, matches: /stanbic/i },
  { alias: /\bpolaris\b/i, matches: /polaris/i },
  { alias: /\bkeystone\b/i, matches: /keystone/i },
  { alias: /\bprovidus\b/i, matches: /providus/i },
];

/** The first bank named in the chat, as a pattern that matches its official name in a provider's bank list. */
export function findBankHint(text: string): RegExp | null {
  for (const b of BANK_ALIASES) if (b.alias.test(text)) return b.matches;
  return null;
}
