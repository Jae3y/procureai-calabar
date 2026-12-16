import { describe, expect, it } from "vitest";
import { sandboxPayoutIsStuck } from "@/lib/domain/payouts";

const stuck = { demoMode: true, testKey: true, ageMs: 60_000, bankCode: "058" };

describe("finishing a test payout the sandbox never finishes", () => {
  it("happens on a demo site with a test key, after a short wait", () => {
    expect(sandboxPayoutIsStuck(stuck)).toBe(true);
    expect(sandboxPayoutIsStuck({ ...stuck, ageMs: 5_000 })).toBe(false);
  });

  it("never happens outside a demo, with a live key, or for the account that is meant to fail", () => {
    expect(sandboxPayoutIsStuck({ ...stuck, demoMode: false })).toBe(false);
    expect(sandboxPayoutIsStuck({ ...stuck, testKey: false })).toBe(false);
    expect(sandboxPayoutIsStuck({ ...stuck, bankCode: "035" })).toBe(false);
  });
});
