import type { ChatFacts } from "./ai";
import { scanChat } from "./patterns";
import { matchItem, priceSignal } from "./prices";
import type { ShieldResult, Signal } from "./types";

export type ChatAssessment = { signals: Signal[]; price: ShieldResult["price"] };

/**
 * Everything the chat itself shows: the fixed rules, then the AI's fenced findings, then the price against the Fair Price
 * Index. Pure, with no database or network, so the accuracy benchmark measures exactly the code that buyers use.
 */
export function assessChat(text: string, ai: ChatFacts | null): ChatAssessment {
  const signals = scanChat(text);
  for (const s of ai?.signals ?? []) if (!signals.some((x) => x.id === s.id)) signals.push(s);
  // A demand for full payment upfront cancels any credit for "pay on delivery", whichever reader found each one.
  if (signals.some((s) => s.id === "full_payment_upfront")) {
    const credit = signals.findIndex((s) => s.id === "pay_on_delivery");
    if (credit >= 0) signals.splice(credit, 1);
  }
  const m = ai?.item && ai.quotedPriceNaira ? matchItem(ai.item) : null;
  if (!m) return { signals, price: null };
  const quoted = ai!.quotedPriceNaira!;
  signals.push(priceSignal(quoted, m));
  return { signals, price: { item: m.item, quotedNaira: quoted, medianNaira: m.medianNaira, unit: m.unit, market: m.market, observedOn: m.observedOn } };
}
