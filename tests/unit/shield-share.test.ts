import { describe, expect, it } from "vitest";
import { newShareId, redactSignals } from "@/lib/shield/share";

describe("shared verdict redaction", () => {
  it("uses fixed wording and never copies the stored title", () => {
    const flags = redactSignals([
      { id: "account_name_mismatch", level: "danger", title: "The account isn't in Ada Stores's name" },
      { id: "reported_account", level: "danger", title: "Account 012****789 has been reported for scams" },
      { id: "account_owner_shown", level: "info", title: "The bank says this account belongs to CHIDI OKON" },
    ]);
    const text = JSON.stringify(flags);
    expect(flags).toHaveLength(3);
    for (const leak of ["Ada", "012", "789", "CHIDI", "OKON"]) expect(text).not.toContain(leak);
  });

  it("drops signals it has no public wording for, and survives bad data", () => {
    expect(redactSignals([{ id: "something_new", level: "danger", title: "Call 08012345678" }])).toEqual([]);
    expect(redactSignals("nonsense")).toEqual([]);
    expect(redactSignals(null)).toEqual([]);
  });

  it("makes unguessable 12-character ids", () => {
    const ids = new Set(Array.from({ length: 500 }, () => newShareId()));
    expect(ids.size).toBe(500);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
  });
});
