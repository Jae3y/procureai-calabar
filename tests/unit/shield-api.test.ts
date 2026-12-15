import { beforeEach, describe, expect, it, vi } from "vitest";
import { OPTIONS as checkOptions, GET as checkGet } from "@/app/api/v1/shield/check/route";
import { GET as openapiGet, OPTIONS as openapiOptions } from "@/app/api/v1/openapi.json/route";
import { DomainError } from "@/lib/domain/errors";
import { handleCheck, publicResult, type CheckDeps } from "@/lib/shield/api/handler";
import { exampleIsValid, EXAMPLE_REQUEST, CURL_EXAMPLE } from "@/lib/shield/api/examples";
import { buildOpenApi } from "@/lib/shield/api/openapi";
import { memoryLimiter, resetMemoryLimiter, takeRequest, windowsFor, type Limiter } from "@/lib/shield/api/rate";
import { CheckRequest, MAX_BODY_BYTES } from "@/lib/shield/api/schema";
import type { ShieldResult } from "@/lib/shield/types";

const RESULT: ShieldResult = {
  level: "high_risk",
  riskScore: 88,
  headline: "Do not pay yet",
  signals: [{ id: "full_payment_upfront", level: "danger", title: "Asks for the full amount first", detail: "Detail", source: "chat", evidence: "send the full amount first" }],
  advice: ["Do not pay"],
  checkId: "chk_123",
  readText: "the whole chat text that must never be echoed back",
  account: null,
  price: null,
  checked: { ai: false, bank: false, registry: false, prices: false, screenshot: false, voiceNote: false },
};

const allow: Limiter = async ({ limit }) => ({ allowed: true, limit, remaining: limit - 1, resetSeconds: 600 });

function deps(overrides: Partial<CheckDeps> = {}): CheckDeps & { check: ReturnType<typeof vi.fn> } {
  const check = vi.fn(async () => RESULT);
  return { limiter: allow, check, ...overrides } as CheckDeps & { check: ReturnType<typeof vi.fn> };
}

const call = (body: unknown, init: { headers?: Record<string, string>; raw?: string; ip?: string } = {}) =>
  new Request("https://api.test/api/v1/shield/check", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": init.ip ?? "203.0.113.5", ...init.headers },
    body: init.raw ?? JSON.stringify(body),
  });

describe("POST /api/v1/shield/check: valid input", () => {
  it("returns the verdict without echoing the chat, with a request id and CORS headers", async () => {
    const d = deps();
    const res = await handleCheck(call({ chatText: "Send the full amount first", vendorName: " Acme " }), d);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.apiVersion).toBe("v1");
    expect(body.requestId).toBe(res.headers.get("x-request-id"));
    expect(body.result.level).toBe("high_risk");
    expect(body.result.readText).toBeUndefined();
    expect(body.result.shareUrl).toBe("https://api.test/shield/r/chk_123");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("ratelimit-remaining")).toBeDefined();
    expect(d.check).toHaveBeenCalledWith({ chatText: "Send the full amount first", vendorName: "Acme", accountNumber: undefined, bankCode: undefined, bankName: undefined });
  });

  it("normalises the account number and accepts an account on its own", async () => {
    const d = deps();
    const res = await handleCheck(call({ accountNumber: "0123 456-789", bankName: "GTB" }), d);
    expect(res.status).toBe(200);
    expect(d.check.mock.calls[0]?.[0]).toMatchObject({ accountNumber: "0123456789", bankName: "GTB" });
  });

  it("keeps a caller's request id when it is plain, and replaces one that is not", async () => {
    const kept = await handleCheck(call({ chatText: "hi" }, { headers: { "x-request-id": "my-trace-12345" } }), deps());
    expect(kept.headers.get("x-request-id")).toBe("my-trace-12345");
    const replaced = await handleCheck(call({ chatText: "hi" }, { headers: { "x-request-id": "bad id with spaces!" } }), deps());
    expect(replaced.headers.get("x-request-id")).toMatch(/^req_[a-f0-9]{24}$/);
  });

  it("the documentation example passes the real schema", () => {
    expect(exampleIsValid()).toBe(true);
    expect(CURL_EXAMPLE).toContain(JSON.stringify(EXAMPLE_REQUEST));
  });
});

describe("POST /api/v1/shield/check: invalid input", () => {
  const errorOf = async (res: Response) => (await res.json()).error as { code: string; message: string; requestId: string; issues?: Array<{ path: string; message: string }> };

  it("422 with a path for each problem, and never calls the engine", async () => {
    const d = deps();
    const res = await handleCheck(call({ accountNumber: "12345", chatText: "x".repeat(8_001), extra: 1 }), d);
    expect(res.status).toBe(422);
    const e = await errorOf(res);
    expect(e.code).toBe("invalid_request");
    expect(e.requestId).toBe(res.headers.get("x-request-id"));
    const paths = (e.issues ?? []).map((i) => i.path);
    expect(paths).toEqual(expect.arrayContaining(["accountNumber", "chatText"]));
    expect(e.issues?.some((i) => i.message.includes("extra") || i.path === "")).toBe(true);
    expect(d.check).not.toHaveBeenCalled();
  });

  it("requires a chat or an account", async () => {
    expect((await handleCheck(call({}), deps())).status).toBe(422);
    expect((await handleCheck(call({ chatText: "   " }), deps())).status).toBe(422);
    expect((await handleCheck(call({ vendorName: "Acme" }), deps())).status).toBe(422);
  });

  it("rejects unknown fields instead of ignoring them", () => {
    expect(CheckRequest.safeParse({ chatText: "hi", chat_text: "typo" }).success).toBe(false);
  });

  it("400 for broken JSON, 415 for the wrong content type", async () => {
    const bad = await handleCheck(call(null, { raw: "{not json" }), deps());
    expect(bad.status).toBe(400);
    expect((await errorOf(bad)).code).toBe("invalid_json");
    const wrong = await handleCheck(call({ chatText: "hi" }, { headers: { "content-type": "text/plain" } }), deps());
    expect(wrong.status).toBe(415);
    expect((await errorOf(wrong)).code).toBe("unsupported_media_type");
  });

  it("413 when the body is over the limit, whether or not Content-Length says so", async () => {
    const big = JSON.stringify({ chatText: "a".repeat(MAX_BODY_BYTES) });
    const declared = await handleCheck(call(null, { raw: big }), deps());
    expect(declared.status).toBe(413);
    expect((await errorOf(declared)).code).toBe("payload_too_large");
    const undeclared = new Request("https://api.test/api/v1/shield/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode(big));
          c.close();
        },
      }),
      duplex: "half",
    } as RequestInit);
    expect((await handleCheck(undeclared, deps())).status).toBe(413);
  });

  it("passes an engine refusal through in the same error shape, and hides unexpected failures", async () => {
    const refused = await handleCheck(call({ chatText: "hi" }), deps({ check: async () => Promise.reject(new DomainError("voice_off", "Not now.", 503)) }));
    expect(refused.status).toBe(503);
    expect((await errorOf(refused)).code).toBe("service_unavailable");
    const client = await handleCheck(call({ chatText: "hi" }), deps({ check: async () => Promise.reject(new DomainError("empty", "Add something.", 400)) }));
    expect(client.status).toBe(400);
    expect((await errorOf(client)).code).toBe("empty");
    const crash = await handleCheck(call({ chatText: "hi" }), deps({ check: async () => Promise.reject(new Error("db password is hunter2")) }));
    expect(crash.status).toBe(500);
    const e = await errorOf(crash);
    expect(e.code).toBe("internal_error");
    expect(JSON.stringify(e)).not.toContain("hunter2");
  });
});

describe("rate limiting", () => {
  beforeEach(() => resetMemoryLimiter());

  it("answers 429 with Retry-After once the burst limit is used", async () => {
    const burst = windowsFor("203.0.113.9")[0]!.limit;
    for (let i = 0; i < burst; i++) {
      const ok = await handleCheck(call({ chatText: "hi" }, { ip: "203.0.113.9" }), deps({ limiter: memoryLimiter }));
      expect(ok.status).toBe(200);
    }
    const res = await handleCheck(call({ chatText: "hi" }, { ip: "203.0.113.9" }), deps({ limiter: memoryLimiter }));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(res.headers.get("ratelimit-remaining")).toBe("0");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect((await res.json()).error.code).toBe("rate_limited");
  });

  it("counts each address on its own", async () => {
    const burst = windowsFor("a")[0]!.limit;
    for (let i = 0; i < burst + 1; i++) await takeRequest(memoryLimiter, "198.51.100.1");
    expect((await takeRequest(memoryLimiter, "198.51.100.2")).allowed).toBe(true);
  });

  it("reports the tightest window while under the limit", async () => {
    const hit = await takeRequest(memoryLimiter, "198.51.100.3");
    expect(hit.allowed).toBe(true);
    expect(hit.remaining).toBe(windowsFor("x")[0]!.limit - 1);
  });
});

describe("CORS and the other methods", () => {
  it("answers a preflight with 204 and the allowed methods and headers", async () => {
    const res = await checkOptions(new Request("https://api.test/api/v1/shield/check", { method: "OPTIONS", headers: { origin: "https://example.com", "access-control-request-method": "POST" } }));
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
    expect(res.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("content-type");
    expect(res.headers.get("x-request-id")).toBeTruthy();
    expect(await res.text()).toBe("");
  });

  it("answers GET on the check route with the JSON error shape and an Allow header", async () => {
    const res = await checkGet(new Request("https://api.test/api/v1/shield/check"));
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toContain("POST");
    expect((await res.json()).error.code).toBe("method_not_allowed");
  });

  it("the OpenAPI route allows cross-site reads and preflights", async () => {
    expect((await openapiOptions(new Request("https://api.test/api/v1/openapi.json", { method: "OPTIONS" }))).status).toBe(204);
    expect((await openapiGet(new Request("https://api.test/api/v1/openapi.json"))).headers.get("access-control-allow-origin")).toBe("*");
  });
});

describe("OpenAPI document", () => {
  it("is OpenAPI 3.1, uses the request's origin, and describes every response the handler can send", async () => {
    const res = await openapiGet(new Request("https://procureai-calabar.vercel.app/api/v1/openapi.json"));
    const doc = await res.json();
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.servers[0].url).toBe("https://procureai-calabar.vercel.app");
    const responses = Object.keys(doc.paths["/api/v1/shield/check"].post.responses).sort();
    expect(responses).toEqual(["200", "400", "413", "415", "422", "429", "500", "503"]);
  });

  it("lists exactly the request fields the schema accepts", () => {
    const doc = buildOpenApi("https://x.test");
    expect(Object.keys(doc.components.schemas.CheckRequest.properties).sort()).toEqual(["accountNumber", "bankCode", "bankName", "chatText", "vendorName"].sort());
    for (const key of Object.keys(doc.components.schemas.CheckRequest.properties)) {
      expect(CheckRequest.safeParse({ chatText: "hello", [key]: key === "accountNumber" ? "0123456789" : key === "bankCode" ? "058" : "text" }).success).toBe(true);
    }
  });

  it("every $ref resolves", () => {
    const text = JSON.stringify(buildOpenApi("https://x.test"));
    const doc = buildOpenApi("https://x.test");
    for (const m of text.matchAll(/#\/components\/schemas\/(\w+)/g)) expect(Object.keys(doc.components.schemas)).toContain(m[1]);
  });
});

describe("publicResult", () => {
  it("drops the chat and gives no link when the check was not saved", () => {
    const out = publicResult({ ...RESULT, checkId: null }, "https://x.test");
    expect(out).not.toHaveProperty("readText");
    expect(out.shareUrl).toBeNull();
  });
});
