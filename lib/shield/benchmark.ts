import { z } from "zod";
import cases from "@/data/shield-benchmark.json";
import { assessChat } from "./assess";
import type { ChatFacts } from "./ai";
import type { VerdictLevel } from "./types";
import { decide, ENOUGH_CHAT } from "./verdict";

/**
 * Measures Shield on labelled chats (data/shield-benchmark.json). Two errors matter and they are counted separately:
 * a scam that gets no warning, and a genuine vendor who is wrongly warned about.
 */

const Case = z.object({ id: z.string(), set: z.enum(["dev", "heldout"]), scam: z.boolean(), tactics: z.array(z.string()), chat: z.string().min(20) });
export type BenchmarkCase = z.infer<typeof Case>;

export const BENCHMARK: readonly BenchmarkCase[] = z.object({ cases: z.array(Case) }).parse(cases).cases;

export type Outcome = { id: string; set: BenchmarkCase["set"]; scam: boolean; level: VerdictLevel; found: string[] };
export type Score = { scams: number; scamsWarned: number; scamsHighRisk: number; genuine: number; genuineWarned: number };

const warned = (l: VerdictLevel) => l === "high_risk" || l === "caution";

export function judge(c: BenchmarkCase, ai: ChatFacts | null): Outcome {
  const { signals } = assessChat(c.chat, ai);
  const v = decide(signals, c.chat.length >= ENOUGH_CHAT);
  return { id: c.id, set: c.set, scam: c.scam, level: v.level, found: signals.map((s) => s.id) };
}

export function score(outcomes: readonly Outcome[]): Score {
  const scams = outcomes.filter((o) => o.scam);
  const genuine = outcomes.filter((o) => !o.scam);
  return {
    scams: scams.length,
    scamsWarned: scams.filter((o) => warned(o.level)).length,
    scamsHighRisk: scams.filter((o) => o.level === "high_risk").length,
    genuine: genuine.length,
    genuineWarned: genuine.filter((o) => warned(o.level)).length,
  };
}
