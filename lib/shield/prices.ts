import { z } from "zod";
import { normalizeName, overlapBp } from "@/lib/domain/matching";
import type { Signal } from "./types";
import calabarPrices from "@/data/calabar-prices.json";

/**
 * The Calabar Fair Price Index: prices observed in person at Calabar markets (Watt Market, Marian Market and others),
 * each with the market, the date and who recorded it. The data lives in data/calabar-prices.json so anyone can check it
 * and send corrections. Nothing in it is estimated or generated.
 */

const Observation = z.object({
  item: z.string().min(2),
  /** Other ways people write the same item ("bag of rice", "rice 50kg"). */
  aliases: z.array(z.string().min(2)).default([]),
  unit: z.string().min(1),
  market: z.string().min(2),
  priceNaira: z.number().int().positive(),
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
export type PriceMatch = { item: string; unit: string; medianNaira: number; market: string; observedOn: string; samples: number };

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

/** Words that describe a purchase but don't identify the item. */
const NOISE = new Set(["A", "AN", "THE", "OF", "BAG", "BAGS", "PIECE", "PIECES", "PCS", "PC", "ONE", "1", "FOR", "PER", "NEW", "ORIGINAL", "GOOD", "QUALITY"]);

function itemTokens(s: string): string[] {
  return normalizeName(s).filter((t) => !NOISE.has(t));
}

/**
 * Finds the index item that best matches what the buyer is buying. Needs a clear match (at least half the words in
 * common) so "rice" never gets compared with "rice cooker".
 */
export function matchItem(query: string, index: PriceIndex = priceIndex()): PriceMatch | null {
  const q = itemTokens(query);
  if (q.length === 0) return null;
  const groups = new Map<string, z.infer<typeof Observation>[]>();
  for (const o of index.observations) {
    const key = o.item.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  let best: { score: number; obs: z.infer<typeof Observation>[] } | null = null;
  for (const obs of groups.values()) {
    const names = [obs[0]!.item, ...obs.flatMap((o) => o.aliases)];
    const score = Math.max(...names.map((n) => overlapBp(q, itemTokens(n))));
    if (score >= 5_000 && (!best || score > best.score)) best = { score, obs };
  }
  if (!best) return null;
  const latest = best.obs.map((o) => o.observedOn).sort().at(-1)!;
  const markets = [...new Set(best.obs.map((o) => o.market))].join(", ");
  return {
    item: best.obs[0]!.item,
    unit: best.obs[0]!.unit,
    medianNaira: medianNaira(best.obs.map((o) => o.priceNaira)),
    market: markets,
    observedOn: latest,
    samples: best.obs.length,
  };
}

/** Below 60% of the market median is suspiciously cheap; above 130% is overpriced. Integer maths only. */
export function priceSignal(quotedNaira: number, m: PriceMatch): Signal {
  const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
  const where = `${m.item} (${m.unit}) costs about ${naira(m.medianNaira)} at ${m.market}, from ${m.samples} price${m.samples === 1 ? "" : "s"} recorded on or before ${m.observedOn}.`;
  if (quotedNaira * 100 < m.medianNaira * 60) {
    return { id: "price_far_below_market", level: "warning", title: `${naira(quotedNaira)} is far below the Calabar market price`, detail: where, source: "prices" };
  }
  if (quotedNaira * 100 > m.medianNaira * 130) {
    return { id: "price_above_market", level: "warning", title: `${naira(quotedNaira)} is well above the Calabar market price`, detail: where, source: "prices" };
  }
  return { id: "price_fair", level: "good", title: `${naira(quotedNaira)} is in line with the Calabar market price`, detail: where, source: "prices" };
}
