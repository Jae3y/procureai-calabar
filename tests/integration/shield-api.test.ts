import { describe, expect, it } from "vitest";
import { OPTIONS, POST } from "@/app/api/v1/shield/check/route";
import { db } from "@/lib/db";

const post = (body: unknown, ip: string) =>
  new Request("http://localhost:3000/api/v1/shield/check", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });

describe("public Shield API against the test database", () => {
  it("checks a chat end to end, saves the check as channel api, and never returns the full chat text", async () => {
    const res = await POST(post({ chatText: "Please send the full amount first before I ship. Only one left, hurry, pay now now." }, "10.1.0.1"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.signals.map((s: { id: string }) => s.id)).toContain("full_payment_upfront");
    expect(["high_risk", "caution"]).toContain(body.result.level);
    // Only the few triggering words come back as `evidence`; the chat itself is never returned.
    const chat = "Please send the full amount first before I ship. Only one left, hurry, pay now now.";
    expect(JSON.stringify(body)).not.toContain(chat);
    expect(body.result.readText).toBeUndefined();
    const saved = await db().shieldCheck.findMany();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.channel).toBe("api");
    expect(body.result.shareUrl).toBe(`http://localhost:3000/shield/r/${saved[0]?.id}`);
  });

  it("rejects invalid input with the documented error shape", async () => {
    const res = await POST(post({ accountNumber: "123" }, "10.1.0.2"));
    expect(res.status).toBe(422);
    const { error } = await res.json();
    expect(error.code).toBe("invalid_request");
    expect(error.issues[0].path).toBeDefined();
    expect(await db().shieldCheck.count()).toBe(0);
  });

  it("limits one address through the shared Postgres counters and leaves other addresses alone", async () => {
    let last = 200;
    for (let i = 0; i < 21; i++) last = (await POST(post({ chatText: "hello there" }, "10.1.0.3"))).status;
    expect(last).toBe(429);
    const limited = await POST(post({ chatText: "hello there" }, "10.1.0.3"));
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect((await POST(post({ chatText: "hello there" }, "10.1.0.4"))).status).toBe(200);
  });

  it("answers the CORS preflight", async () => {
    const res = await OPTIONS(new Request("http://localhost:3000/api/v1/shield/check", { method: "OPTIONS", headers: { origin: "https://example.com" } }));
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });
});
