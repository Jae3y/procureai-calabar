import { describe, expect, it } from "vitest";
import { readTextLimited } from "@/lib/http/body";
import { SHIELD_CHECK_MAX_BODY_BYTES } from "@/lib/shield/limits";

function post(body: string, headers: Record<string, string> = {}): Request {
  return new Request("https://example.test/x", { method: "POST", body, headers });
}

describe("readTextLimited", () => {
  it("returns a body within the limit", async () => {
    expect(await readTextLimited(post("hello"), 10)).toBe("hello");
  });

  it("refuses a body over the limit with a 413", async () => {
    await expect(readTextLimited(post("x".repeat(11)), 10)).rejects.toMatchObject({ status: 413, code: "payload_too_large" });
  });

  it("refuses on the declared length before reading", async () => {
    await expect(readTextLimited(post("hi", { "content-length": "999" }), 10)).rejects.toMatchObject({ status: 413 });
  });

  it("counts bytes, not characters", async () => {
    await expect(readTextLimited(post("₦₦₦₦"), 10)).rejects.toMatchObject({ status: 413 });
  });

  it("leaves room for a full screenshot and voice note on the check route", () => {
    expect(SHIELD_CHECK_MAX_BODY_BYTES).toBeGreaterThan(6_000_000);
  });
});
