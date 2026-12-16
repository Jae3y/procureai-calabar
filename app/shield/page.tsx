import type { Metadata } from "next";
import { ShieldChecker } from "@/components/shield";
import { SiteShell } from "@/components/site-shell";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { pageAccount } from "@/lib/http/page-auth";
import { isProviderError, payments } from "@/lib/payments";
import { pageMetadata } from "@/lib/seo";
import { recentShieldStats } from "@/lib/shield/registry";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  path: "/shield",
  title: "ProcureAI Shield: check a vendor before you pay",
  description: "Paste a vendor's chat, screenshot or voice note. Shield spots the tricks scammers use in Calabar and across Nigeria, checks the account with the bank, and tells you why. Free.",
});

/** ProcureAI Shield, built during the TCC Hackathon 2026 sprint. Free and open to everyone. */
export default async function ShieldPage() {
  const signedIn = Boolean(await pageAccount());
  let banks: Array<{ name: string; code: string }> = [];
  try {
    banks = [...(await payments().banks()).banks].sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    if (!isProviderError(err)) throw err;
    log.warn({ err: err.message }, "shield: bank list unavailable; the page works without the picker");
  }
  const stats = await recentShieldStats().catch(() => null);
  return (
    <SiteShell signedIn={signedIn}>
      <div className="account-narrow shield-page">
        <ShieldChecker banks={banks} testBank={!env().PAYSTACK_SECRET_KEY?.startsWith("sk_live_")} stats={stats} />
      </div>
    </SiteShell>
  );
}
