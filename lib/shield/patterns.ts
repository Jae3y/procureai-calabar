import type { Signal, SignalId } from "./types";

/**
 * Deterministic scam patterns, matched against the vendor's chat. These run on every check, with or without an AI
 * provider, so Shield never goes blind when a model is down.
 *
 * Vendors in Calabar write in English, Pidgin and a mix of both, often without punctuation. The patterns cover the
 * common forms of each tactic in all three. What the buyer reads back is always plain English.
 */

/** `unless` is tested on the whole sentence around a match, and cancels it: "we will never ask for your OTP". */
type Pattern = { id: SignalId; re: RegExp; unless?: RegExp };

const P = (id: SignalId, re: RegExp, unless?: RegExp): Pattern => ({ id, re, unless });

const NEVER_ASKS = /\b(never|nobody|no one|not|don'?t|won'?t|no go|no dey|beware)\b[^.!?\n]*\b(ask|send|give|share|tell|request|collect|need|otp|pin|card)/i;
const NOT_NEEDED = /\b(no need|not necessary|don'?t (send|pay|transfer|need|have to)|do not (send|pay|transfer|need)|no (send|pay)|never pay)\b/i;
const BUYER_PROTECTED = /\b(after|when|once|until|till) (you|u|una) (don |have |must |fit )?(see|seen|check|checked|inspect|inspected|confirm|confirmed|collect|receive|received|test|tested)\b|\b(check|inspect|test|see) (it|am|them|the \w+)?[^.!?\n]{0,20}\b(first|before (you|u) pay|then (you )?pay)\b/i;
const ALL_INCLUDED = /\b(include|includes|included|inclusive|free|not from us|no (extra|hidden|other))\b/i;
const REFUSES_POD = /\b(no(?! (?:wahala|problem|worry|worries|issue|shaking|qualms))|not|don'?t|do not|never|can'?t|cannot|without)\b[^.!?\n]{0,30}\b(pay(ment)?|cash|pod)\b/i;
const RELATIVE = "(sister|brother|wife|husband|mum|mummy|mother|dad|daddy|father|cousin|friend|manager|boss|madam|oga|accountant|partner|business partner|pa|aunty|uncle|son|daughter|secretary|sales ?girl|colleague|agent)";
const REL = (before: string, after: string) => new RegExp(before + RELATIVE + after, "i");

export const PATTERNS: readonly Pattern[] = [
  // Asking for one-time codes, PINs, BVN or card details. No genuine vendor ever needs these.
  P("asks_for_otp_or_pin", /\b(otp|one[- ]time (pass)?code|token)\b.{0,40}\b(send|give|forward|tell|share|read)\b|\b(send|give|forward|tell|share|read)\b.{0,40}\b(otp|one[- ]time (pass)?code)\b/i),
  P("asks_for_otp_or_pin", /\b(send|give|forward|tell|share)\b.{0,30}\b(your )?(atm |card )?(pin|bvn|cvv|card (number|details))\b/i),
  P("asks_for_otp_or_pin", /\bcode (wey|wen|which|that) (dem|them|they|the bank) (send|sent)\b/i),

  P("asks_for_otp_or_pin", /\b(send|give|forward|tell|share|read|type|drop|enter|provide|submit|fill|call|bring|need)\b[^.!?\n]{0,50}\b(otp|o\.t\.p|bvn|nin|cvv|card (number|details|pin)|atm (card|pin)|pin|password|passcode|(verification|confirmation|security|authori[sz]ation|\d[- ]digits?) (code|number|pin)|code)\b/i, NEVER_ASKS),
  P("asks_for_otp_or_pin", /\b(otp|code|password|\d digits?|digits|one number|a number|some numbers?)\b[^.!?\n]{0,60}\b(send|give|forward|tell|share|read|drop|call)\b[^.!?\n]{0,12}\b(me|us|am|it)\b/i, NEVER_ASKS),
  P("asks_for_otp_or_pin", /\b(\d|three|four) (digits|numbers)\b[^.!?\n]{0,15}\bback\b/i, NEVER_ASKS),

  // Full payment before delivery.
  P("full_payment_upfront", /\b(full|complete|total|100\s?%)\s*(payment|pay|amount|money)\b.{0,40}\b(before|first|upfront|up front|in advance)\b/i, NOT_NEEDED),
  P("full_payment_upfront", /\b(pay|send|transfer)\s+(the\s+)?(full|complete|total|whole|all the)\s+(money|amount|payment)\b/i, NOT_NEEDED),
  P("full_payment_upfront", /\b(pay|send|transfer)\s+(the\s+)?(money\s+)?first\b.{0,40}\b(before|then)\b.{0,30}\b(i|we|go)\b.{0,15}\b(send|ship|deliver|dispatch|bring)\b/i, NOT_NEEDED),
  P("full_payment_upfront", /\bno (pay|payment) on delivery\b|\bwe don'?t do (pay(ment)? on delivery|pod)\b|\bi no (dey )?do (pay(ment)? on delivery|pod)\b/i),
  P("full_payment_upfront", /\bmake you (pay|send( the)? money) first\b/i),

  P("full_payment_upfront", /\b(payment|pay|money|transfer)\b[^.!?\n]{0,15}\b(before|validates?|confirms?|secures?)\b[^.!?\n]{0,15}\b(dispatch|delivery|deliver|order|ship|shipping|waybill|send|release|pick ?up)\b/i, BUYER_PROTECTED),
  P("full_payment_upfront", /\b(no(?! (?:wahala|problem|worry|worries|issue|shaking|qualms))|not|don'?t|do not|never|can'?t|cannot|stopped?)\b[^.!?\n]{0,25}\b(cash|pay|payment)[- ](on|after|upon)[- ]delivery\b/i),
  P("full_payment_upfront", /\b(once|when|after|immediately|as soon as|until|till|the moment)\b[^.!?\n]{0,15}\b(i|we)\b[^.!?\n]{0,10}\b(see|seen|confirm|receive|get|gets|collect)\b[^.!?\n]{0,25}\b(alert|transfer|payment|money|full|deposit|credit)\b/i),
  P("full_payment_upfront", /\b(after|once) (the |your |you make )?(full )?(payment|transfer|you pay|you don pay|you send)\b[^.!?\n]{0,40}\b(get|deliver|delivery|send|ship|dispatch|waybill|receive|bring|reach|address)\b/i),
  P("full_payment_upfront", /\b(make|do|send|drop|complete) (the |your |full )?(payment|pay|money|transfer)\b[^.!?\n]{0,15}\b(first|upfront|up front|in advance|now)\b/i, NOT_NEEDED),
  P("full_payment_upfront", /\b(pay|send|transfer|drop|bring)\b[^.!?\n]{0,12}\b(finish|everything|all the money|complete money|full money|the complete|the full|the whole|at once|in full)\b/i, NOT_NEEDED),
  P("full_payment_upfront", /\b(pay|paid|payment|send (the )?money|transfer)\b[^.!?\n]{0,30}\bbefore\b[^.!?\n]{0,15}\b(go|come|see|inspect|inspection|view|viewing|check|ship|send|deliver|dispatch|waybill|package|release|bring|meet)\b/i, NOT_NEEDED),
  P("full_payment_upfront", /\b(pay|send|transfer|drop)\b[^.!?\n]{0,25}\b(make|so|then) (i|we|my rider|the rider)\b[^.!?\n]{0,12}\b(package|pack|send|waybill|ship|bring|deliver|dispatch|release|book)\b/i, NOT_NEEDED),
  P("full_payment_upfront", /\b(make|do|send) (your|the) (transfer|payment)\b[^.!?\n]{0,40}\b(send|share|drop)\b[^.!?\n]{0,10}\b(proof|receipt|evidence|screenshot)\b/i, NOT_NEEDED),

  P("full_payment_upfront", /\b(pay|send|transfer|drop)\b[^.!?\n]{0,30}\b(first|now|today)?\b[^.!?\n]{0,15}\b(and|then|so|,)\s*(i|we)( go| will|'ll| can| fit)\b[^.!?\n]{0,12}\b(send|ship|waybill|release|deliver|dispatch|refund|bring)\b/i, NOT_NEEDED),

  // Paying into someone else's account.
  P("third_party_account", /\b(my|our)\s+(sister|brother|wife|husband|mum|mother|dad|father|cousin|friend|manager|boss|madam|oga|accountant|partner|pa|aunty|uncle)('?s)?\s+(account|acct|acc|number)\b/i),
  P("third_party_account", /\b(account|acct)\b.{0,30}\b(is|dey|get)\b.{0,15}\b(issue|problem|restricted|blocked|frozen|wahala|pnd|post no debit)\b/i),
  P("third_party_account", /\b(use|pay (in)?to|send (it )?to)\s+this\s+(other|second|new)\s+(account|acct|number)\b/i),

  P("third_party_account", REL("\\b(my|our|the|him|her)\\s+", "('?s)?\\s+(own|bank|opay|palmpay|moniepoint|kuda|gtb|access|uba|zenith|first bank|wallet)?\\s*(account|acct|acc|aza|own|opay|palmpay|moniepoint|kuda|wallet)\\b")),
  P("third_party_account", REL("\\b(my|our|the|to)\\s+", "\\b[^.!?\\n]{0,25}\\b(collects?|receives?|handles?|go collect|go receive)\\b[^.!?\\n]{0,15}\\b(payments?|money|am)\\b")),
  P("third_party_account", REL("\\b(send|pay|transfer|put|drop)\\b[^.!?\\n]{0,25}\\b(to|into|for|through)\\s+(my|our)\\s+", "\\b")),
  P("third_party_account", /\b(my|our|main|business|company) (own )?(bank )?(account|acct|aza|app)\b[^.!?\n]{0,25}\b(limit|issue|problem|restrict\w*|block\w*|fr[eo]ez\w*|frozen|wahala|down|maintenance|not working|no dey work)\b/i),
  P("third_party_account", /\bmine (has|have|don|is|get|dey)\b[^.!?\n]{0,20}\b(limit|issue|problem|restricted|blocked|wahala|down)\b/i),
  P("third_party_account", /\b(account )?name\b[^.!?\n]{0,20}\b(is|go be|will be|dey) (different|another)\b|\b(don'?t|no) (worry|mind)\b[^.!?\n]{0,15}\b(the |about the )?(account )?name\b/i),

  P("third_party_account", /\b(pay|send|transfer|deposit)\b[^.!?\n]{0,30}\b(to (her|him)|(my |a |the )?(personal|private|new|other|different|another) (bank )?(account|acct|number|aza))\b/i, NOT_NEEDED),

  // Fees invented after the deal: clearance, customs, waybill "before release".
  P("advance_fee", /\b(clearance|customs|release|activation|insurance|registration|processing|tax|vat|duty|waybill|dispatch|logistics)\s+(fee|charge|money)\b.{0,50}\b(before|first|to (release|send|clear|deliver)|then)\b/i),
  P("advance_fee", /\b(pay|send)\b.{0,25}\b(clearance|customs|release|activation|insurance)\b/i),

  P("advance_fee", /\b(clearance|clearing|customs?|storage|demurrage|insurance|release|activation|processing|registration|waybill|logistics?|handling|security|verification|inspection|viewing|stamp|permit|tax|duty|levy|parking|gate|union|police|form|agreement)\b[^\n]{0,30}\b(fee|fees|charges?|duty|levy|money|bill|of \d|\d[\d,.]*k?)\b[^\n]{0,80}\b(before|release|first|held|hold|holding|extra|additional|refund(able|ed)?|deduct|remove|or (they|e|it)|so (that )?(they|we|i)|make (dem|them|e|i|we)|today|now)\b/i, ALL_INCLUDED),
  P("advance_fee", /\b(held|hold|holding|seized?|stuck|stopped?|detained?)\b[^\n]{0,80}\b(pay|send|fee|charges?|settle)\b/i, ALL_INCLUDED),
  P("advance_fee", /\b(needs?|requires?|want|pay|send|ask(ing)? for)\b[^.!?\n]{0,25}\b(clearance|customs?|storage|demurrage|insurance|release|activation|registration|refundable|(inspection|viewing|additional|extra) (fee|charge|money|payment))\b/i, ALL_INCLUDED),

  P("advance_fee", /\b(pay|send|demand|want|need|needs)\b[^.!?\n]{0,10}\b\d[\d,.]*k?\b[^.!?\n]{0,15}\b(for|to)\b[^.!?\n]{0,25}\b(security|retrieval|fix|unlock|unblock|activate|verify|verification|clear|customs?|police|settle|process|insurance|release (it|am|the))\b/i, ALL_INCLUDED),

  // Half or more before delivery.
  P("large_part_upfront", /\b(send|pay|transfer|drop)\s+(me\s+)?(half|50\s?%|part|some|deposit|small)\b.{0,25}\b(now|first|before|upfront|make i|so i)\b/i, NOT_NEEDED),
  P("large_part_upfront", /\b(half|50\s?%|60\s?%|70\s?%|75\s?%|80\s?%)\s*(payment|pay|of the (money|amount))?\s*(now|first|before|upfront|up front|in advance)\b/i),
  P("large_part_upfront", /\bbalance\s+(on|after|when|for)\s+(delivery|you (receive|collect|get))\b/i),

  P("large_part_upfront", /\b(pay|send|drop|deposit|make|need|bring|transfer)\b[^.!?\n]{0,25}\b(half|[4-9]\d ?(%|percent|per cent)|deposit|commitment|down ?payment|part payment|advance( payment)?|something small)\b/i, NOT_NEEDED),
  P("large_part_upfront", /\b(commitment|reservation|booking|holding) (fee|money|payment)\b/i, NOT_NEEDED),

  // Pressure to pay now.
  P("pressure_to_pay_now", /\b(today only|only today|last day|ends today|offer ends|promo ends|before (it|price) (finish|increase|go up)|price (go|will) (increase|go up))\b/i),
  P("pressure_to_pay_now", /\b(only one|last one|one (remain|left)|e remain (only )?one|remaining one)\b/i),
  P("pressure_to_pay_now", /\b(many|plenty|other|another|two|three|\d+)( other)? (people|customers|buyers) (don |dey |are |don dey )*(ask|asking|waiting|want|interested|book)\b/i),
  P("pressure_to_pay_now", /\b(pay|send|transfer)\b.{0,20}\b(now now|right now|immediately|asap|fast fast|quick)\b/i),
  P("pressure_to_pay_now", /\b(driver|rider|dispatch|bike man|waybill)\b.{0,30}\b(waiting|dey wait|is here|don come|on (the|his) way)\b/i),

  P("pressure_to_pay_now", /\b(pay|payment|send|transfer|deposit|money|alert|drop)\b[^\n]{0,60}\b(sharp sharp|now now|quick quick|fast fast|urgent(ly)?|asap)\b|\b(hurry( up)?|do fast|do quick|be fast|time (is|dey) (going|go|running))\b/i, /\b(no|not|don'?t)\b[^.!?\n]{0,10}\b(hurry|rush|urgent)/i),
  P("pressure_to_pay_now", /\b(pay|payment|send|transfer|deposit)\b[^.!?\n]{0,40}\b(before \d|within (the )?(next )?\d|in (the )?next \d|in \d+ ?(min|hour|hr)|this (minute|moment)|immediately|right away|today today)/i),
  P("pressure_to_pay_now", /\b(clos(es?|ing)|ends?|ending|expires?|finish(es)?|over)\b[^.!?\n]{0,12}\bin \d+ ?(min|hour|hr)/i),
  P("pressure_to_pay_now", /\b(another|other|one|the other|somebody|someone|many|plenty|several|people)\b[^.!?\n]{0,15}\b(person|buyers?|customers?|man|woman|guy|people|else|students?|don|dey)\b[^.!?\n]{0,15}\b(dey (come|call|ask|wait|rush|beg)|(is|are) (coming|calling|asking|waiting|ready|interested|rushing|already)|wan (buy|pay|carry|take)|wants? (it|to)|ready|don (pay|price)|offering|calling me|call me)\b/i),
  P("pressure_to_pay_now", /\b(i|we)('ll| will| go| fit| must)? (give|sell|release)\b[^.!?\n]{0,15}\b(another|other|someone|somebody|next)\b/i),
  P("pressure_to_pay_now", /\bor (else )?(they|it|we|i|e|dem)( will|'ll| go)\b[^.!?\n]{0,10}\b(auction|sell|give|cancel|return|destroy|lose|seize)/i),
  P("pressure_to_pay_now", /\b(only|just|na) (one|two|three|\d+|1|2|3)( pieces?| pcs| rooms?| slots?)? (left|remain(ing)?|dey)\b|\bna (only )?(one|1|two|2) remain\b/i),
  P("pressure_to_pay_now", /\bprice\b[^.!?\n]{0,15}\b(go|will|fit|is going to|about to)\b[^.!?\n]{0,8}\b(up|increase|change|rise|add|cost)/i),

  // Refusing inspection or pickup.
  P("refuses_inspection", /\bno (inspection|pick ?up|pickup|viewing|visit)\b|\b(i|we) (don'?t|do not|no dey) (do|allow) (inspection|pick ?up|pickup|viewing|visit)\b/i),
  P("refuses_inspection", /\b(you )?(can'?t|cannot|no fit) (come|see|inspect|visit|check)\b.{0,25}\b(shop|store|warehouse|office|goods|item|place)\b/i),
  P("refuses_inspection", /\b(we|i) (no get|don'?t have|do not have) (a )?(physical )?(shop|store|office)\b/i),

  P("refuses_inspection", /\b(no|don'?t|do not|not|never|can'?t|cannot)\b[^.!?\n]{0,20}\b(allow|accept|do|entertain|offer|permit|let)\b[^.!?\n]{0,25}\b(inspection|visits?|visitors?|people|customers|anyone|viewing|pick ?up|video( call)?|come)\b/i),
  P("refuses_inspection", /\b(you|u|una|nobody|no one)\b[^.!?\n]{0,8}\b(can'?t|cannot|no fit|no go fit|not)\b[^.!?\n]{0,10}\b(come|see|inspect|visit|check|view|pick)\b/i),
  P("refuses_inspection", /\b(camera|phone camera|video)\b[^.!?\n]{0,12}\b(is|dey|don|no)\b[^.!?\n]{0,8}\b(bad|spoil\w*|fault\w*|broken|not working|work)\b/i),
  P("refuses_inspection", /\b(strictly|purely|only|just)\b[^.!?\n]{0,5}\bonline\b|\bonline\b[^.!?\n]{0,15}\bonly\b|\bna (only )?online (we|i) dey\b/i, /\b(visit|come to|walk)\b/i),
  P("refuses_inspection", /\b(i|we|the owner|landlord)( have| don|'ve|'m| am| dey)? (travel(led|ed)?|out of town|not in (town|calabar)|no dey (town|calabar))\b/i),
  P("refuses_inspection", /\b(no|don'?t|not)\b[^.!?\n]{0,10}\b(get|have|run|own)\b[^.!?\n]{0,12}\b(shop|store|office|showroom)\b/i),

  P("refuses_inspection", /\b(no|not|don'?t|can'?t|cannot)\b[^.!?\n]{0,15}\b(meet( ?up)?|meeting)\b/i),

  // In the vendor's favour.
  P("pay_on_delivery", /\b(pay(ment)?|pay me) (on|after|when you (receive|see|collect|get))\s*(delivery|it|am|the (goods|item|order))?\b|\bpod\b|\bpay when (e|it) reach\b/i, REFUSES_POD),
  P("pay_on_delivery", /\bpay\b[^.!?\n]{0,25}\b(when|after|once|at) (he|she|e|it|they|you|the (driver|rider|goods|food|item)|your \w+)\b[^.!?\n]{0,15}\b(reach|arrives?|collect|receive|see|check|inspect|test|bring|get)\b/i, REFUSES_POD),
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

/** A line the buyer wrote: "Buyer: …", "Me: …", with or without an exported chat's "[14/12, 10:02]" or "14/12/2026, 10:02 -" in front. */
const BUYER_LINE = /^[ \t]*(?:\[[^\]\n]{4,30}\][ \t]*|\d{1,2}[/.]\d{1,2}[/.]\d{2,4},?[ \t]+\d{1,2}:\d{2}(?:[ \t]?[ap]m)?[ \t]*-[ \t]*)?(?:buyer|me|you|customer|client)[ \t]*:.*$/gim;

/**
 * The chat with the buyer's own lines blanked out. Only what the vendor says can count against the vendor: "should I pay
 * the full amount first?" is a question, not a demand. Blanks keep the length, so positions still line up with the chat.
 */
export function vendorWords(chat: string): string {
  return chat.replace(BUYER_LINE, (line) => " ".repeat(line.length));
}

/** The first match whose own sentence does not cancel it. */
function firstUncancelled(text: string, re: RegExp, unless: RegExp | undefined): RegExpExecArray | null {
  if (!unless) return re.exec(text);
  for (const m of text.matchAll(new RegExp(re.source, `${re.flags}g`))) {
    const start = Math.max(...[".", "!", "?", "\n"].map((c) => text.lastIndexOf(c, m.index - 1))) + 1;
    const rest = text.slice(m.index + m[0].length).search(/[.!?\n]/);
    const end = rest < 0 ? text.length : m.index + m[0].length + rest;
    if (!unless.test(text.slice(start, end))) return m;
  }
  return null;
}

/** Runs every pattern over the vendor's side of the chat. One signal per id: the first match wins. */
export function scanChat(chat: string): Signal[] {
  const found = new Map<SignalId, Signal>();
  const text = vendorWords(chat);
  if (!text.trim()) return [];
  for (const { id, re, unless } of PATTERNS) {
    if (found.has(id)) continue;
    const m = firstUncancelled(text, re, unless);
    if (!m) continue;
    const d = describe(id);
    found.set(id, { id, level: d.level, title: d.title, detail: d.detail, evidence: evidenceAround(chat, m.index, m[0].length), match: m[0], source: "chat" });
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
