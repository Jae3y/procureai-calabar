import { describe, expect, it, vi } from "vitest";
import { DomainError } from "@/lib/domain/errors";
import { handleUssd, ussdScreen, USSD_MAX_CHARS, type UssdDeps } from "@/lib/shield/ussd-handler";
import { ussdStep, ussdVerdict } from "@/lib/shield/ussd";
import { PRACTICE_ACCOUNT } from "@/lib/shield/practice";
import { reportScamAccount } from "@/lib/shield/registry";
import { decide } from "@/lib/shield/verdict";
import type { ShieldResult } from "@/lib/shield/types";

const ACCT = "0123456789";
const form = (text: string, phone = "+2348030000000") => new URLSearchParams({ sessionId: "s1", phoneNumber: phone, text }).toString();

function result(danger: boolean): ShieldResult {
  const v = decide(danger ? [{ id: "account_name_mismatch", level: "danger", title: "The account isn't in Mama Ruth Foods's name", detail: "", source: "bank" }] : [], true);
  return { ...v, checkId: null, readText: "", account: { accountNumber: ACCT, bankName: "Opay", resolvedName: "A Very Long Account Holder Name That Goes On And On" }, price: null, checked: { ai: false, bank: true, registry: true, prices: false, screenshot: false, voiceNote: false } };
}

function deps(over: Partial<UssdDeps> = {}): UssdDeps {
  return {
    rateLimit: vi.fn(async () => undefined),
    check: vi.fn(async () => result(true)),
    report: vi.fn(async () => ({ created: true })),
    reporterKey: (p) => `ussd:${p}`,
    ...over,
  };
}

const valid = (s: string) => /^(CON|END) /.test(s) && s.length <= USSD_MAX_CHARS;

describe("USSD handler", () => {
  it("shows a valid CON main menu on a new session", async () => {
    const r = await handleUssd(form(""), "ip", deps());
    expect(r.startsWith("CON ")).toBe(true);
    expect(valid(r)).toBe(true);
  });

  it("walks every menu step to a valid screen", async () => {
    for (const t of ["1", `1*${ACCT}`, "3", "7", "1*123", `1*${ACCT}*0`, "0", "*", "1**", "1*abc"]) {
      expect(valid(await handleUssd(form(t), "ip", deps())), t).toBe(true);
    }
  });

  it("checks a vendor account and ends with the verdict", async () => {
    const d = deps();
    const r = await handleUssd(form(`1*${ACCT}*6`), "ip", d);
    expect(d.check).toHaveBeenCalledWith({ accountNumber: ACCT, bankName: "Opay" });
    expect(r).toMatch(/^END HIGH RISK/);
    expect(valid(r)).toBe(true);
  });

  it("reports a scam account", async () => {
    const d = deps();
    const r = await handleUssd(form(`2*${ACCT}`), "ip", d);
    expect(d.report).toHaveBeenCalledWith({ accountNumber: ACCT, reporterKey: "ussd:+2348030000000" });
    expect(r).toMatch(/^END Thank you/);
  });

  it("refuses an oversized or garbage body without calling anything", async () => {
    const d = deps();
    expect(valid(await handleUssd(`text=${"1*".repeat(5_000)}`, "ip", d))).toBe(true);
    expect(valid(await handleUssd("%%%not a form", "ip", d))).toBe(true);
    expect(valid(await handleUssd(form(`1*${"9".repeat(3_000)}`), "ip", d))).toBe(true);
    expect(d.check).not.toHaveBeenCalled();
    expect(d.report).not.toHaveBeenCalled();
  });

  it("handles repeated identical posts the same way each time", async () => {
    const d = deps();
    const a = await handleUssd(form(`1*${ACCT}*6`), "ip", d);
    const b = await handleUssd(form(`1*${ACCT}*6`), "ip", d);
    expect(a).toBe(b);
  });

  it("turns a rate limit into a polite END screen", async () => {
    const d = deps({ rateLimit: async () => { throw new DomainError("rate_limited", "Too many attempts. Try again in 60 seconds.", 429); } });
    const r = await handleUssd(form(`1*${ACCT}*6`), "ip", d);
    expect(r).toBe("END Too many attempts. Try again in 60 seconds.");
  });

  it("never throws and never leaks when a dependency crashes", async () => {
    const r = await handleUssd(form(`1*${ACCT}*6`), "ip", deps({ check: async () => { throw new Error("db password=hunter2"); } }));
    expect(r).toBe("END Shield couldn't finish that check. Try again shortly.");
    const r2 = await handleUssd(form(`2*${ACCT}`), "ip", deps({ report: async () => { throw new Error("boom"); } }));
    expect(valid(r2)).toBe(true);
  });

  it("answers before the handset session gives up when the check is slow", async () => {
    const d = deps({ deadlineMs: 20, check: () => new Promise(() => undefined) });
    const r = await handleUssd(form(`1*${ACCT}*6`), "ip", d);
    expect(r).toMatch(/^END Shield is slow/);
  });

  it("does not lock everyone out when the carrier omits the phone number", async () => {
    const keys: string[] = [];
    const d = deps({ rateLimit: async (k) => { keys.push(k); } });
    await handleUssd(new URLSearchParams({ sessionId: "sA", text: `2*${ACCT}` }).toString(), "1.2.3.4", d);
    await handleUssd(new URLSearchParams({ sessionId: "sB", text: `2*${ACCT}` }).toString(), "1.2.3.4", d);
    await handleUssd(new URLSearchParams({ text: `2*${ACCT}` }).toString(), "1.2.3.4", d);
    expect(new Set(keys).size).toBe(3);
  });

  it("forces any text into a CON/END screen within the limit", () => {
    expect(ussdScreen("hello")).toBe("END hello");
    expect(valid(ussdScreen(`END ${"x".repeat(500)}`))).toBe(true);
    expect(valid(ussdScreen(`CON ${"x".repeat(500)}`))).toBe(true);
  });
});

describe("USSD menu text", () => {
  it("every fixed screen fits the limit", () => {
    for (const t of ["", "1", `1*${ACCT}`, "3", "7", "1*123"]) {
      const s = ussdStep(t);
      expect(s.kind).toBe("screen");
      if (s.kind === "screen") expect(valid(s.text), t).toBe(true);
    }
  });

  it("rejects account numbers that hold letters or symbols", () => {
    expect(ussdStep("1*01234abc5678").kind).toBe("screen");
    expect(ussdStep("1*0123 456 789*6")).toEqual({ kind: "check", accountNumber: ACCT, bankName: "Opay" });
  });

  it("verdicts for clean and risky accounts fit one screen", () => {
    expect(valid(ussdVerdict(result(true)))).toBe(true);
    expect(valid(ussdVerdict(result(false)))).toBe(true);
  });
});

describe("the practice account", () => {
  it("can't be reported, so nobody can spoil the examples", async () => {
    await expect(reportScamAccount({ accountNumber: PRACTICE_ACCOUNT.number, what: "Reported by a tester", channel: "web", reporterKey: "ip:x" })).rejects.toThrow("practice account");
  });
});
