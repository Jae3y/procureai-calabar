import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/shield/watch/route";
import { db } from "@/lib/db";
import { reportScamAccount, reviewReport } from "@/lib/shield/registry";

const ctx = { params: Promise.resolve({}) };
const get = () => GET(new Request("http://localhost:3000/api/shield/watch", { headers: { "x-forwarded-for": "10.9.9.9" } }), ctx);

describe("Scam watch route", () => {
  it("is empty and honest when nothing is stored", async () => {
    const body = await (await get()).json();
    expect(body).toMatchObject({ reportedAccounts: 0, totalReports: 0, totalChecks: 0, patterns: [], recent: [] });
  });

  it("counts real reports, masks accounts, and leaves out rejected reports and free text", async () => {
    await reportScamAccount({ accountNumber: "0123456789", vendorName: "Ada Stores", what: "Took 50k for a phone and blocked me", amountLostNaira: 50_000, channel: "web", reporterKey: "ip:a" });
    await reportScamAccount({ accountNumber: "0123456789", what: "Same account took my money too", channel: "ussd", reporterKey: "ip:b" });
    await reportScamAccount({ accountNumber: "9876543210", what: "Fake generator seller, never delivered", channel: "web", reporterKey: "ip:c" });
    const rejected = await db().scamReport.findFirstOrThrow({ where: { accountNumber: "9876543210" } });
    await reviewReport(rejected.id, "REJECTED", "not a scam");
    await db().shieldCheck.create({ data: { channel: "web", level: "high_risk", riskScore: 90, signals: [{ id: "full_payment_upfront", level: "danger", title: "x" }] } });

    const text = await (await get()).text();
    const body = JSON.parse(text);
    expect(body).toMatchObject({ reportedAccounts: 1, totalReports: 2, unconfirmedAccounts: 1, selfReportedLossNaira: 50_000, totalChecks: 1, highRiskChecks: 1 });
    expect(body.patterns[0]).toMatchObject({ id: "full_payment_upfront", checks: 1 });
    expect(body.recent).toHaveLength(2);
    expect(text).not.toContain("0123456789");
    expect(text).not.toContain("9876543210");
    expect(text).not.toContain("blocked me");
  });
});
