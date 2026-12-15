import "dotenv/config";
import { writeFileSync } from "node:fs";
import { readChatWithAi } from "@/lib/shield/ai";
import { BENCHMARK, judge, score, type Outcome } from "@/lib/shield/benchmark";

/**
 * npm run shield:benchmark            rules only: no network, no keys
 * npm run shield:benchmark -- --ai    rules plus the AI reader (needs AI_API_KEY); add --save to write data/shield-accuracy.json
 */
const withAi = process.argv.includes("--ai");
const save = process.argv.includes("--save");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function print(label: string, all: Outcome[]) {
  for (const set of ["dev", "heldout"] as const) {
    const s = score(all.filter((o) => o.set === set));
    console.log(`${label.padEnd(10)} ${set.padEnd(8)} scams warned ${s.scamsWarned}/${s.scams} (high risk ${s.scamsHighRisk}), genuine wrongly warned ${s.genuineWarned}/${s.genuine}`);
  }
  for (const o of all) {
    const bad = o.scam ? o.level !== "high_risk" && o.level !== "caution" : o.level === "high_risk" || o.level === "caution";
    if (bad) console.log(`  wrong: ${o.id} scam=${o.scam} level=${o.level} found=${o.found.join(",") || "nothing"}`);
  }
}

const rules = BENCHMARK.map((c) => judge(c, null));
print("rules", rules);

if (withAi) {
  const full: Outcome[] = [];
  let model = "";
  let unread = 0;
  for (const c of BENCHMARK) {
    let facts = null;
    for (let i = 0; i < 4 && !facts; i++) {
      if (i > 0) await wait(15_000);
      facts = await readChatWithAi(c.chat);
    }
    if (!facts) unread++;
    model = facts?.model ?? model;
    full.push(judge(c, facts));
    await wait(1_500); // stay inside the free tier's rate limit
  }
  print("rules+ai", full);
  console.log(`model ${model}; chats the AI could not read: ${unread}`);
  const by = (o: Outcome[], set: string) => score(o.filter((x) => x.set === set));
  if (save) {
    const out = { measuredOn: new Date().toISOString().slice(0, 10), model, aiUnread: unread, rules: { dev: by(rules, "dev"), heldout: by(rules, "heldout") }, rulesAndAi: { dev: by(full, "dev"), heldout: by(full, "heldout") } };
    writeFileSync("data/shield-accuracy.json", `${JSON.stringify(out, null, 2)}\n`);
    console.log("saved data/shield-accuracy.json");
  }
}
