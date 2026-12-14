import type { Metadata } from "next";
import { AdminLogin } from "@/components/admin-console";
import { ReviewReport } from "@/components/shield-review";
import { SiteShell } from "@/components/site-shell";
import { db } from "@/lib/db";
import { pageIsAdmin } from "@/lib/http/page-auth";
import { shieldStats } from "@/lib/shield/registry";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shield · Admin · ProcureAI", robots: { index: false } };

/** The owner reviews scam reports. A confirmed report makes Shield call the account high risk. */
export default async function AdminShieldPage() {
  if (!(await pageIsAdmin())) return <AdminLogin />;
  const [pending, stats] = await Promise.all([
    db().scamReport.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 100 }),
    shieldStats(),
  ]);
  return (
    <SiteShell signedIn>
      <section className="account-wide">
        <h1 className="account-title">Shield reports</h1>
        <p className="note">
          {stats.checks} checks · {stats.highRisk} high risk · {stats.reportedAccounts} accounts reported. Confirm a report only when the evidence
          holds up; one confirmed report marks the account high risk for everyone.
        </p>
        <div className="account-block">
          <div className="account-block-head">
            <h2>Waiting for review ({pending.length})</h2>
          </div>
          {pending.length === 0 ? <p className="note">Nothing to review.</p> : null}
          <ul className="account-list">
            {pending.map((r) => (
              <li key={r.id} style={{ display: "block" }}>
                <strong className="mono">{r.accountNumber}</strong>{" "}
                <span className="note">
                  · {r.bankName ?? "bank not given"} · {r.vendorName || "no name"} · {r.channel}
                  {r.amountLostNaira ? ` · lost ₦${r.amountLostNaira.toLocaleString("en-NG")}` : ""}
                </span>
                <p style={{ margin: "6px 0" }}>{r.what}</p>
                <ReviewReport id={r.id} />
              </li>
            ))}
          </ul>
        </div>
      </section>
    </SiteShell>
  );
}
