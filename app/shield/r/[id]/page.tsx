import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SignalList, VerdictBanner } from "@/components/shield";
import { SiteShell } from "@/components/site-shell";
import { pageAccount } from "@/lib/http/page-auth";
import { pageMetadata } from "@/lib/seo";
import { getPublicVerdict, HEADLINES } from "@/lib/shield/share";

export const dynamic = "force-dynamic";

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const day = (d: Date) => d.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const v = await getPublicVerdict(id);
  if (!v) return pageMetadata({ path: `/shield/r/${id}`, title: "ProcureAI Shield", description: "Check a vendor before you pay, free.", noindex: true });
  const flags = v.flags.filter((f) => f.level === "danger" || f.level === "warning").length;
  const description = flags > 0 ? `${flags} warning sign${flags === 1 ? "" : "s"} found. Check your own vendor before you pay, free.` : "Check your own vendor before you pay, free.";
  return pageMetadata({
    path: `/shield/r/${id}`,
    title: `${HEADLINES[v.level]} · ProcureAI Shield`,
    description,
    image: { url: `/shield/r/${id}/og`, alt: `ProcureAI Shield verdict: ${HEADLINES[v.level]}` },
    noindex: true,
  });
}

/** A shared Shield verdict. Shows the verdict, the redacted red flags and the price comparison: never the chat, a name or an account number. */
export default async function SharedVerdictPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await getPublicVerdict(id);
  if (!v) notFound();
  const signedIn = Boolean(await pageAccount());
  return (
    <SiteShell signedIn={signedIn}>
      <div className="account-narrow shield-page">
        <p className="eyebrow">Checked with ProcureAI Shield · {day(v.createdAt)}</p>
        <VerdictBanner level={v.level} headline={HEADLINES[v.level]} riskScore={v.riskScore} />
        <SignalList signals={v.flags.map((f) => ({ level: f.level, title: f.text }))} />
        {v.price ? (
          <>
            <h2 className="shield-h2">Price compared with the market</h2>
            <p>
              {v.price.item} ({v.price.unit}): the vendor quoted <strong>{naira(v.price.quotedNaira)}</strong>. The usual price is about{" "}
              <strong>{naira(v.price.medianNaira)}</strong>, from {v.price.market}, latest {v.price.observedOn}.
            </p>
          </>
        ) : null}
        <p className="note">
          Someone shared this check to warn others. The vendor&apos;s chat, name and account number are not shown. This link expires on {day(v.expiresAt)}.
        </p>
        <div className="shield-actions">
          <Link href="/shield" className="btn btn-sm">
            Check your own vendor, free
          </Link>
        </div>
      </div>
    </SiteShell>
  );
}
