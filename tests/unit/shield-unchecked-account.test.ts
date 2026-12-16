import { describe, expect, it } from "vitest";
import { decide } from "@/lib/shield/verdict";

// A buyer who has just typed an account number must be told the bank check did not happen, not asked to type it again.
describe("a verdict when the account could not be checked with the bank", () => {
  it("says so, and what to do instead", () => {
    const v = decide([], false, { bankName: "Guaranty Trust Bank" });
    expect(v.level).toBe("not_enough_info");
    expect(v.headline).toBe("We couldn't check this account with the bank right now");
    expect(v.advice[0]).toMatch(/ask the vendor for the account name/i);
    expect(v.advice.join(" ")).not.toMatch(/enter the account number/i);
  });

  it("asks for the bank when none was chosen", () => {
    const v = decide([], false, { bankName: null });
    expect(v.advice[0]).toMatch(/choose the vendor's bank/i);
  });

  it("keeps the usual verdict when there are warning signs or no account", () => {
    expect(decide([], false).headline).toBe("Not enough to go on yet");
    const danger = decide([{ id: "third_party_account", level: "danger", title: "t", detail: "d", source: "chat" }], false, { bankName: "GTB" });
    expect(danger.headline).toBe("High risk: don't pay this vendor yet");
  });
});
