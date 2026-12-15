import { z } from "zod";
import { normalizeName } from "@/lib/domain/matching";
import type { Signal } from "./types";
import calabarPrices from "@/data/calabar-prices.json";

/**
 * The Fair Price Index: published, dated prices for things people in Calabar commonly buy from vendors online, each with
 * its source, a link and the area it describes (Calabar, Cross River, Lagos or national). The data lives in
 * data/calabar-prices.json so anyone can check every number and send corrections. Nothing in it is estimated or generated.
 */

const Area = z.enum(["Calabar", "Cross River", "Lagos", "Nigeria"]);

const Observation = z.object({
  item: z.string().min(2),
  /** Other ways people write the same item ("bag of rice 50kg", "foreign rice 50kg"). */
  aliases: z.array(z.string().min(2)).default([]),
  unit: z.string().min(1),
  /** Who published the price, e.g. "Jiji listing, Calabar". */
  source: z.string().min(2),
  url: z.url(),
  area: Area,
  priceNaira: z.number().int().positive(),
  /** The date on the source, or the date it was read when the source shows none (see `note`). */
  observedOn: z.iso.date(),
  note: z.string().optional(),
});

export const PriceIndexSchema = z.object({
  title: z.string(),
  collectedBy: z.string(),
  method: z.string(),
  observations: z.array(Observation),
});

export type PriceIndex = z.infer<typeof PriceIndexSchema>;
export type PriceMatch = {
  item: string;
  unit: string;
  medianNaira: number;
  /** Where the prices come from, for the buyer to read ("Jiji listings, Calabar; Ogabassey"). */
  market: string;
  observedOn: string;
  samples: number;
  /** True only when every price behind the median is from Calabar or Cross River. */
  local: boolean;
};

let cached: PriceIndex | null = null;

export function priceIndex(): PriceIndex {
  cached ??= PriceIndexSchema.parse(calabarPrices);
  return cached;
}

/** Median of integer naira prices, rounded down. */
export function medianNaira(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.floor((s[mid - 1]! + s[mid]!) / 2);
}

/** Words that describe a purchase or its condition but don't identify the item. */
const NOISE = new Set([
  "A", "AN", "THE", "OF", "BAG", "BAGS", "PIECE", "PIECES", "PCS", "PC", "ONE", "1", "FOR", "PER", "NEW", "BRAND",
  "ORIGINAL", "GOOD", "QUALITY", "USED", "UK", "US", "LONDON", "TOKUNBO", "FOREIGN", "NIGERIAN", "CLEAN", "NEAT", "SEALED",
]);
/** Phone storage ("256GB") changes the price a little, not the item: ignored. Weights and volumes ("50KG") are kept. */
const STORAGE = /^\d+(GB|TB)$/;

/** The item's identity as a set of words: "50 kg Bag of Rice" and "rice 50kg" both become {RICE, 50KG}. */
export function itemTokens(s: string): string[] {
  const joined = s.replace(/(\d+)\s*(kg|g|gb|tb|litres?|liters?|l|cl|ml)\b/gi, "$1$2");
  return normalizeName(joined).filter((t) => !NOISE.has(t) && !STORAGE.test(t));
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  const sb = new Set(b);
  return a.every((t) => sb.has(t));
}

/**
 * Finds the index item the buyer is buying. Only an exact match counts (the same words once condition and storage are
 * set aside): "iPhone 13" never borrows the iPhone 13 Pro's price, and "bag of rice" with no size gets no price at all,
 * because a wrong price warning is worse than none.
 */
export function matchItem(query: string, index: PriceIndex = priceIndex()): PriceMatch | null {
  const q = itemTokens(query);
  if (q.length === 0) return null;
  const groups = new Map<string, z.infer<typeof Observation>[]>();
  for (const o of index.observations) {
    const key = o.item.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  for (const obs of groups.values()) {
    const names = [obs[0]!.item, ...obs.flatMap((o) => o.aliases)];
    if (!names.some((n) => sameSet(q, itemTokens(n)))) continue;
    return {
      item: obs[0]!.item,
      unit: obs[0]!.unit,
      medianNaira: medianNaira(obs.map((o) => o.priceNaira)),
      market: [...new Set(obs.map((o) => o.source))].join("; "),
      observedOn: obs.map((o) => o.observedOn).sort().at(-1)!,
      samples: obs.length,
      local: obs.every((o) => o.area === "Calabar" || o.area === "Cross River"),
    };
  }
  return null;
}

/** Below 60% of the market median is suspiciously cheap; above 130% is overpriced. Integer maths only. */
export function priceSignal(quotedNaira: number, m: PriceMatch): Signal {
  const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
  const named = m.item.toLowerCase().includes(m.unit.toLowerCase()) ? m.item : `${m.item} (${m.unit})`;
  const where = `${named} usually costs about ${naira(m.medianNaira)}: the middle of ${m.samples} published price${m.samples === 1 ? "" : "s"} (${m.market}), latest ${m.observedOn}.`;
  const market = m.local ? "the Calabar market price" : "the usual market price";
  if (quotedNaira * 100 < m.medianNaira * 60) {
    return { id: "price_far_below_market", level: "warning", title: `${naira(quotedNaira)} is far below ${market}`, detail: where, source: "prices" };
  }
  if (quotedNaira * 100 > m.medianNaira * 130) {
    return { id: "price_above_market", level: "warning", title: `${naira(quotedNaira)} is well above ${market}`, detail: where, source: "prices" };
  }
  return { id: "price_fair", level: "good", title: `${naira(quotedNaira)} is in line with ${market}`, detail: where, source: "prices" };
}
