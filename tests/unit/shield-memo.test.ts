import { describe, expect, it, vi } from "vitest";
import { memoFor } from "@/lib/shield/memo";

describe("memoFor", () => {
  it("loads once for many callers at the same time, then again after the period", async () => {
    let clock = 0;
    const load = vi.fn(async () => load.mock.calls.length);
    const get = memoFor(1_000, load, () => clock);
    expect(await Promise.all([get(), get(), get()])).toEqual([1, 1, 1]);
    clock = 999;
    await get();
    expect(load).toHaveBeenCalledTimes(1);
    clock = 1_000;
    expect(await get()).toBe(2);
  });

  it("does not remember a failure", async () => {
    const load = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error("down")).mockResolvedValue("up");
    const get = memoFor(60_000, load);
    await expect(get()).rejects.toThrow("down");
    await expect(get()).resolves.toBe("up");
  });
});
