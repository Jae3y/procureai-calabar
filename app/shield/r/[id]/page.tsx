import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SignalList, VerdictBanner } from "@/components/shield";
import { SiteShell } from "@/components/site-shell";
import { db } from "@/lib/db";
import { pageAccount } from "@/lib/http/page-auth";
import { pageMetadata } from "@/lib/seo";
import type { VerdictLevel } from "@/lib/shield/types";

export const dynamic = "force-dynamic";

const HEADLINES: Record<VerdictLevel, string> = {
  high_risk: "High risk: don't pay this vendor yet",
  caution: "Be careful: there are warning signs",
  no_red_flags: "No red flags found",
  not_enough_info: "Not enough to go on yet",
};

const Saved = z.array(z.object({ id: z.string(), level: z.enum(["danger", "warning", "good", "info"]), title: z.string() }));

async function load(id: string) {
  if (!/^[a-z0-9]{20,40}$/.test(id)) return null;
  return db().shieldCheck.findUnique({ where: { id } });
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const c = await load(id);
  const head = c ? HEADLINES[c.level as VerdictLevel] : "ProcureAI Shield";
  return pageMetadata({ path: `/shield/r/${id}`, title: `${head} · ProcureAI Shield`, description: "A vendor checked with ProcureAI Shield. Check your own vendor before you pay, free.", noindex: true });
}

/** A shared Shield verdict. Holds only the verdict and the signal titles: never the chat or the account number. */
export default async function SharedVerdict({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await load(id);
  if (!c) notFound();
  const signals = Saved.safeParse(c.signals).data ?? [];
  const level = c.level as VerdictLevel;
  const signedIn = Boolean(await pageAccount());
  return (
    <SiteShell signedIn={signedIn}>
      <div className="account-narrow shield-page">
        <p className="eyebrow">Checked with ProcureAI Shield · {c.createdAt.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" })}</p>
        <VerdictBanner level={level} headline={HEADLINES[level]} riskScore={c.riskScore} />
        <SignalList signals={signals} />
        <p className="note">Someone shared this check to warn others. The vendor&apos;s chat and account number aren&apos;t shown.</p>
        <div className="shield-actions">
          <Link href="/shield" className="btn btn-sm">Check your own vendor, free</Link>
        </div>
      </div>
    </SiteShell>
  );
}
