import { describe, expect, it } from "vitest";
import { fitsBank } from "@/lib/shield/nuban";

describe("the NUBAN check digit", () => {
  it("accepts the Central Bank's own worked example (First Bank, 000001457, check digit 9)", () => {
    expect(fitsBank("0000014579", "011")).toBe(true);
  });

  it("rejects every other last digit for the same account", () => {
    for (const d of "012345678") expect(fitsBank(`000001457${d}`, "011")).toBe(false);
  });

  it("accepts exactly one last digit per bank, and two at most for a bank that absorbed another", () => {
    const fits = (code: string) => [..."0123456789"].filter((d) => fitsBank(`208711459${d}`, code)).length;
    expect(fits("058")).toBe(1);
    expect(fits("044")).toBeGreaterThanOrEqual(1);
    expect(fits("044")).toBeLessThanOrEqual(2);
  });

  it("gives no answer for fintechs, unknown banks and malformed numbers", () => {
    expect(fitsBank("8012345678", "999992")).toBeNull();
    expect(fitsBank("12345", "058")).toBeNull();
  });
});
