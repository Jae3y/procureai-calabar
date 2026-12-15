import { describe, expect, it } from "vitest";
import { countPatterns, maskAccount, maskName } from "@/lib/shield/watch";

describe("Scam watch masking", () => {
  it("never returns a full account number", () => {
    expect(maskAccount("0123456789")).toBe("012••••789");
    expect(maskAccount("0123456789")).not.toContain("3456");
    expect(maskAccount("12")).toBe("••••");
  });

  it("keeps only the first letter of each word of a name", () => {
    expect(maskName("Ada Stores Ltd")).toBe("A•• S•••• L••");
    expect(maskName("  ")).toBeNull();
    expect(maskName(null)).toBeNull();
  });
});

describe("Scam watch pattern counts", () => {
  it("counts each known trick once per check, most common first", () => {
    const rows = [
      { signals: [{ id: "full_payment_upfront" }, { id: "full_payment_upfront" }, { id: "pressure_to_pay_now" }] },
      { signals: [{ id: "full_payment_upfront" }] },
      { signals: [{ id: "price_fair" }] },
    ];
    const out = countPatterns(rows);
    expect(out.map((p) => [p.id, p.checks])).toEqual([
      ["full_payment_upfront", 2],
      ["pressure_to_pay_now", 1],
    ]);
    expect(out[0]?.share).toBeCloseTo(2 / 3);
  });

  it("ignores good and info signals, unknown ids and malformed rows", () => {
    expect(countPatterns([{ signals: null }, { signals: "x" }, { signals: [{ id: 5 }, { id: "account_name_matches" }] }])).toEqual([]);
    expect(countPatterns([])).toEqual([]);
  });
});
