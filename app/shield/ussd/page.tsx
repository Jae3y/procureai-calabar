import type { Metadata } from "next";
import Link from "next/link";
import { UssdPhone } from "@/components/shield-ussd";
import { SiteShell } from "@/components/site-shell";
import { pageAccount } from "@/lib/http/page-auth";
import { pageMetadata } from "@/lib/seo";
import { PRACTICE_ACCOUNT } from "@/lib/shield/practice";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  path: "/shield/ussd",
  title: "Shield on any phone · ProcureAI Shield",
  description: "Check a vendor's account from a basic phone, with no data and no app. Try the USSD menu here.",
});

export default async function UssdPage() {
  const signedIn = Boolean(await pageAccount());
  return (
    <SiteShell signedIn={signedIn}>
      <div className="account-narrow shield-page">
        <p className="eyebrow">ProcureAI Shield</p>
        <h1 className="account-title">Shield on any phone</h1>
        <p className="note">
          No smartphone, no data, no app. This phone runs the same menu and the same checks a mobile network would call, so you can try it
          before the short code goes live.
        </p>
        <UssdPhone />
        <p className="note">
          To try a check, choose 1 and enter the practice account <strong className="mono">{PRACTICE_ACCOUNT.number}</strong>, then any bank. It
          belongs to nobody.
        </p>
        <div className="shield-actions">
          <Link href="/shield" className="btn btn-sm">
            Check a vendor online
          </Link>
        </div>
      </div>
    </SiteShell>
  );
}
