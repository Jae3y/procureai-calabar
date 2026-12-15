import { describe, expect, it } from "vitest";
import accuracy from "@/data/shield-accuracy.json";
import { fenceFacts } from "@/lib/shield/ai";
import { assessChat } from "@/lib/shield/assess";
import { BENCHMARK, judge, score } from "@/lib/shield/benchmark";
import { scanChat, vendorWords } from "@/lib/shield/patterns";
import { safeReply } from "@/lib/shield/reply";

const facts = (chat: string, tactics: Array<{ id: string; quote: string }>) => fenceFacts(chat, { vendorName: null, item: null, quotedPriceNaira: null, tactics }, "test");
const ids = (chat: string) => scanChat(chat).map((s) => s.id);

describe("Shield benchmark", () => {
  const rules = BENCHMARK.map((c) => judge(c, null));

  it("the published rules-only figures are what the code scores today", () => {
    for (const set of ["dev", "heldout"] as const) expect(score(rules.filter((o) => o.set === set))).toEqual(accuracy.rules[set]);
  });

  it("the chats hold no account or phone numbers, and every id is unique", () => {
    for (const c of BENCHMARK) expect(c.chat).not.toMatch(/\d{10}/);
    expect(new Set(BENCHMARK.map((c) => c.id)).size).toBe(BENCHMARK.length);
  });
});

describe("Only the vendor's words count against the vendor", () => {
  it("ignores the buyer's lines, with or without a chat export's date in front", () => {
    expect(ids("Buyer: Should I pay the full amount first?\nVendor: No need, come to the shop.")).toEqual([]);
    expect(ids("[14/12/2026, 10:02] Me: should I send you the OTP?\nVendor: no")).toEqual([]);
    expect(ids("Buyer: ok\nVendor: send me the OTP")).toEqual(["asks_for_otp_or_pin"]);
  });

  it("keeps every position in place, so the marked words line up with the chat", () => {
    const chat = "Buyer: hello\nVendor: send me the OTP";
    expect(vendorWords(chat)).toHaveLength(chat.length);
    const [s] = scanChat(chat);
    expect(chat).toContain(s!.match);
  });

  it("a vendor who warns about scams is not accused of one", () => {
    expect(ids("Vendor: We will never ask you for your OTP or PIN.")).toEqual([]);
    expect(ids("Vendor: Don't pay the full amount before you see the goods.")).toEqual([]);
  });
});

describe("AI findings are fenced to the vendor's words", () => {
  it("drops a quote the buyer wrote", () => {
    expect(facts("Buyer: should I pay everything first?\nVendor: no", [{ id: "full_payment_upfront", quote: "pay everything first" }]).signals).toEqual([]);
  });

  it("drops a refusal to inspect when the words are about something else", () => {
    const chat = "Vendor: We don't do pay on delivery o.";
    expect(facts(chat, [{ id: "refuses_inspection", quote: "We don't do pay on delivery" }]).signals).toEqual([]);
    expect(facts(chat, [{ id: "pay_on_delivery", quote: "We don't do pay on delivery" }]).signals).toEqual([]);
  });

  it("finds a quote whatever its case or spacing, and returns it as the chat wrote it", () => {
    const [s] = facts("Vendor: You cannot  COME to\nour shop", [{ id: "refuses_inspection", quote: "you cannot come to our shop" }]).signals;
    expect(s?.match).toBe("You cannot  COME to\nour shop");
  });

  it("a demand for full payment cancels credit for pay on delivery from either reader", () => {
    const chat = "Vendor: pay the full amount first. Last week you pay when it arrives.";
    const found = assessChat(chat, facts(chat, [{ id: "pay_on_delivery", quote: "you pay when it arrives" }])).signals.map((s) => s.id);
    expect(found).toContain("full_payment_upfront");
    expect(found).not.toContain("pay_on_delivery");
  });
});

describe("The reply a buyer can send back", () => {
  it("asks one question per warning sign and ends without rushing", () => {
    const r = safeReply("high_risk", [{ id: "full_payment_upfront" }, { id: "large_part_upfront" }, { id: "third_party_account" }, { id: "pressure_to_pay_now" }])!;
    expect(r.match(/^\d\./gm)).toHaveLength(2); // full payment covers the smaller demand
    expect(r).toMatch(/your own name/);
    expect(r.trim().split("\n").at(-1)).toMatch(/another buyer/);
  });

  it("gives no reply when the buyer should stop talking, or nothing is wrong", () => {
    expect(safeReply("high_risk", [{ id: "asks_for_otp_or_pin" }, { id: "full_payment_upfront" }])).toBeNull();
    expect(safeReply("high_risk", [{ id: "reported_account" }])).toBeNull();
    expect(safeReply("no_red_flags", [{ id: "pay_on_delivery" }])).toBeNull();
  });
});
