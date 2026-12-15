import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "@/components/site-shell";
import { pageAccount } from "@/lib/http/page-auth";
import { log } from "@/lib/log";
import { pageMetadata } from "@/lib/seo";
import { recentWatch, type WatchData } from "@/lib/shield/watch";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  path: "/shield/watch",
  title: "Scam watch: what buyers have reported · ProcureAI Shield",
  description: "Live counts of scam accounts reported to ProcureAI Shield, the tricks it finds most often, and recent reports. Account numbers are always masked.",
});

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const num = (n: number) => n.toLocaleString("en-NG");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });

/** Public Scam watch: real counts from Shield's own tables, with masked accounts. */
export default async function ScamWatchPage() {
  const signedIn = Boolean(await pageAccount());
  let data: WatchData | null = null;
  try {
    data = await recentWatch();
  } catch (err) {
    log.error({ err }, "shield watch: could not read the report tables");
  }
  return (
    <SiteShell signedIn={signedIn}>
      <div className="account-narrow shield-page">
        <p className="eyebrow">ProcureAI Shield</p>
        <h1 className="shield-h2" style={{ fontSize: "clamp(28px, 4vw, 40px)" }}>Scam watch</h1>
        <p className="note">
          The tricks Shield finds in recent checks, and the accounts buyers have reported. Reports are unconfirmed until reviewed, and
          account numbers and names are always masked.
        </p>
        {data === null ? (
          <p className="shield-error">Scam watch is not available right now. Please try again in a few minutes.</p>
        ) : (
          <WatchBody data={data} />
        )}
        <div className="shield-actions" style={{ marginTop: 32 }}>
          <Link href="/shield" className="btn btn-sm">
            Check a vendor before you pay
          </Link>
        </div>
      </div>
    </SiteShell>
  );
}

function WatchBody({ data }: { data: WatchData }) {
  return (
    <>
      <h2 className="shield-h2">Tricks Shield finds most often</h2>
      {data.patterns.length === 0 ? (
        <p className="note">
          {data.patternSampleSize === 0 ? "Shield has not checked any vendors yet, so there is nothing to count." : "None of the checks so far showed one of the known tricks."}
        </p>
      ) : (
        <>
          <ol className="shield-bars">
            {data.patterns.map((p) => (
              <li key={p.id}>
                <span>{p.label}</span>
                <strong>
                  {num(p.checks)} of {num(data.patternSampleSize)}
                </strong>
                <span className="shield-bar" aria-hidden="true">
                  <span style={{ width: `${Math.round(p.share * 100)}%` }} />
                </span>
              </li>
            ))}
          </ol>
          <p className="note">
            Counted over the {num(data.patternSampleSize)} most recent checks. Of {num(data.totalChecks)} checks in all, {num(data.highRiskChecks)} were rated high risk.
          </p>
        </>
      )}
      {data.totalReports === 0 ? (
        <section className="shield-report" aria-label="No reports yet">
          <h2 className="shield-h2">No scam reports yet</h2>
          <p className="note">
            Nobody has reported a scam account to Shield so far. When someone does, it shows here, with the account number masked.
            Been scammed? Check the vendor on the <Link href="/shield">Shield page</Link> and report their account.
          </p>
        </section>
      ) : (
        <>
          <dl className="shield-stats" style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", margin: 0 }}>
            <Stat label="Accounts reported" value={num(data.reportedAccounts)} />
            <Stat label="Confirmed after review" value={num(data.confirmedAccounts)} />
            <Stat label="Awaiting review" value={num(data.unconfirmedAccounts)} />
            <Stat label="Reports, last 30 days" value={num(data.reportsLast30Days)} />
          </dl>
          {data.selfReportedLossNaira > 0 ? (
            <p className="note">Reporters say they lost {naira(data.selfReportedLossNaira)} in total. This is what people told us. We have not verified it.</p>
          ) : null}
          <h2 className="shield-h2">Recent reports</h2>
          <ul className="shield-signals">
            {data.recent.map((r) => (
              <li key={r.id}>
                <span className="shield-mark" aria-hidden="true" style={{ color: r.status === "confirmed" ? "var(--red)" : "var(--muted)" }}>
                  !
                </span>
                <div>
                  <strong style={{ fontFamily: "var(--font-mono)" }}>{r.account}</strong>
                  {r.bank ? ` · ${r.bank}` : ""}
                  {r.vendor ? ` · ${r.vendor}` : ""}
                  <div className="note">
                    {day(r.date)} · {r.status === "confirmed" ? "Confirmed after review" : "Unconfirmed"} · via {r.channel}
                    {r.amountLostNaira ? ` · ${naira(r.amountLostNaira)} reported lost` : ""}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="note">Updated {day(data.generatedAt)}.</p>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="shield-report" style={{ padding: 16, gap: 4 }}>
      <dd style={{ margin: 0, font: "600 30px/1 var(--font-display)" }}>{value}</dd>
      <dt className="note" style={{ margin: 0 }}>{label}</dt>
    </div>
  );
}
