import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "@/components/site-shell";
import accuracy from "@/data/shield-accuracy.json";
import { pageAccount } from "@/lib/http/page-auth";
import { pageMetadata } from "@/lib/seo";
import type { Score } from "@/lib/shield/benchmark";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  path: "/shield/accuracy",
  title: "How accurate is Shield? · ProcureAI Shield",
  description: "Shield measured on chats it had never seen: how many scams it warns about, and how often it wrongly warns about a genuine vendor.",
});

const pct = (n: number, of: number) => `${Math.round((n / of) * 100)}%`;

/** The benchmark results, read from the file `npm run shield:benchmark -- --ai --save` writes. Nothing here is typed by hand. */
export default async function AccuracyPage() {
  const signedIn = Boolean(await pageAccount());
  const full: Score = accuracy.rulesAndAi.heldout;
  const rules: Score = accuracy.rules.heldout;
  return (
    <SiteShell signedIn={signedIn}>
      <div className="account-narrow shield-page">
        <p className="eyebrow">ProcureAI Shield</p>
        <h1 className="account-title">How accurate is Shield?</h1>
        <p className="note">
          We tested Shield on {full.scams + full.genuine} invented chats it had never seen, written by a different AI model in English and
          Nigerian Pidgin. Two mistakes matter: missing a scam, and wrongly accusing an honest vendor. We count both.
        </p>
        <dl style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", margin: 0 }}>
          <Figure value={`${full.scamsWarned} of ${full.scams}`} label={`scam chats got a warning (${pct(full.scamsWarned, full.scams)})`} />
          <Figure value={`${full.genuineWarned} of ${full.genuine}`} label={`genuine vendors were wrongly warned about (${pct(full.genuineWarned, full.genuine)})`} />
        </dl>
        <h2 className="shield-h2">Where it gets honest vendors wrong</h2>
        <p className="note">
          Most of the wrong warnings were honest vendors who asked for all or half of the money before sending anything. Shield warns about
          that on purpose, because the buyer carries the risk. It does not mean the vendor is a scammer, and the reply Shield writes gives
          them a way to answer.
        </p>
        <h2 className="shield-h2">If the AI is down</h2>
        <p className="note">
          The fixed rules still run. On their own they warned on {rules.scamsWarned} of {rules.scams} scam chats and wrongly warned on{" "}
          {rules.genuineWarned} of {rules.genuine} genuine ones. Because they miss more, Shield never says &quot;no red flags&quot; from the
          rules alone. It says there is not enough to go on.
        </p>
        <h2 className="shield-h2">What this does not prove</h2>
        <p className="note">
          The test is small and the chats are invented, so real results will differ. A clever scammer can write a chat with no warning signs.
          That is why Shield also checks the bank account, the price and past reports, and never calls a vendor safe.
        </p>
        <p className="note">
          Measured on {accuracy.measuredOn} with {accuracy.model}. Every chat and the scoring code are in the{" "}
          <a href="https://github.com/Jae3y/procureai-calabar/blob/main/data/shield-benchmark.json">public repository</a>, so anyone can run it again.
        </p>
        <div className="shield-actions">
          <Link href="/shield" className="btn btn-sm">
            Check a vendor
          </Link>
        </div>
      </div>
    </SiteShell>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="shield-report" style={{ gap: 8, display: "flex", flexDirection: "column-reverse", justifyContent: "flex-end" }}>
      <dt className="note" style={{ margin: 0 }}>{label}</dt>
      <dd style={{ margin: 0, font: "600 40px/1 var(--font-display)", letterSpacing: "-0.03em" }}>{value}</dd>
    </div>
  );
}
