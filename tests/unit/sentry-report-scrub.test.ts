import { describe, expect, it } from "vitest";
import { buildEvent } from "@/lib/notify/sentry";

describe("error reports sent to Sentry", () => {
  it("mask phone numbers, account numbers and emails in the error message", () => {
    const e = new Error("Could not check 0123456789 for ada@example.com, phone +2348031234567");
    const ev = buildEvent(e, { where: "route:test" });
    const value = ev.exception.values[0]?.value ?? "";
    expect(value).not.toMatch(/0123456789|ada@example\.com|8031234567/);
    expect(value).toContain("[number]");
    expect(value).toContain("[email]");
  });

  it("remove sensitive extra fields", () => {
    const ev = buildEvent(new Error("x"), { where: "w", extra: { accountNumber: "0123456789", step: "bank" } });
    expect(ev.extra).toEqual({ accountNumber: "[removed]", step: "bank" });
  });
});
