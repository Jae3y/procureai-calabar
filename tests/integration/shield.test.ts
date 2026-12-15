import { describe, expect, it, vi } from "vitest";
import { POST as checkPost } from "@/app/api/shield/check/route";
import { POST as reportPost } from "@/app/api/shield/report/route";
import { POST as ussdPost } from "@/app/api/shield/ussd/route";
import { POST as whatsappPost } from "@/app/api/shield/whatsapp/route";
import { GET as cloudGet, POST as cloudPost } from "@/app/api/shield/whatsapp-cloud/route";
import { db } from "@/lib/db";
import { resetEnvCache } from "@/lib/env";
import { settleAfterResponse } from "@/lib/http/after";
import { checkVendor } from "@/lib/shield/check";
import { registryStatus, reportScamAccount, reviewReport } from "@/lib/shield/registry";
import { twilioSignature } from "@/lib/shield/whatsapp";
import { cloudSignature } from "@/lib/shield/whatsapp-cloud";

const ACCT = "0123456789";
const post = (path: string, body: unknown, ip = "10.0.0.1") =>
  new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
const ctx = { params: Promise.resolve({}) };

describe("Shield scam registry", () => {
  it("counts each reporter once per account, and keeps their latest account of it", async () => {
    await reportScamAccount({ accountNumber: ACCT, what: "Collected 50k for a phone and blocked me", channel: "web", reporterKey: "ip:a" });
    const again = await reportScamAccount({ accountNumber: ACCT, what: "Collected 50k and blocked me on WhatsApp", channel: "web", reporterKey: "ip:a" });
    expect(again.created).toBe(false);
    expect(await registryStatus(ACCT)).toEqual({ confirmed: 0, pending: 1 });
    const rows = await db().scamReport.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.what).toMatch(/WhatsApp/);
  });

  it("the database refuses malformed account numbers, even written directly", async () => {
    await expect(
      db().scamReport.create({ data: { accountNumber: "12345", what: "bad", channel: "web", reporterKey: "ip:x" } }),
    ).rejects.toThrow();
    await expect(
      db().scamReport.create({ data: { accountNumber: ACCT, what: "x", channel: "carrier-pigeon", reporterKey: "ip:x" } }),
    ).rejects.toThrow();
  });

  it("an unconfirmed report is a caution; a confirmed one makes the account high risk", async () => {
    await reportScamAccount({ accountNumber: ACCT, what: "Took my money for rice and disappeared", channel: "web", reporterKey: "ip:b" });
    const before = await checkVendor({ accountNumber: ACCT }, "web");
    expect(before.signals.map((s) => s.id)).toContain("unconfirmed_reports");
    expect(before.level).toBe("caution");

    const [r] = await db().scamReport.findMany();
    await reviewReport(r!.id, "CONFIRMED", "Bank statement checked");
    const after = await checkVendor({ accountNumber: ACCT }, "web");
    expect(after.level).toBe("high_risk");
    expect(after.signals[0]?.id).toBe("reported_account");
  });

  it("a rejected report no longer counts", async () => {
    await reportScamAccount({ accountNumber: ACCT, what: "Just angry at a late delivery", channel: "web", reporterKey: "ip:c" });
    const [r] = await db().scamReport.findMany();
    await reviewReport(r!.id, "REJECTED", "Not a scam");
    expect(await registryStatus(ACCT)).toEqual({ confirmed: 0, pending: 0 });
  });
});

describe("Shield check API", () => {
  it("returns a verdict, saves only the verdict, and never stores the chat", async () => {
    const chat = "Vendor: pay the full amount before I ship. Send me the OTP so I can confirm. Account 0123456789 GTB";
    const res = await checkPost(post("/api/shield/check", { chatText: chat }), ctx);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.level).toBe("high_risk");
    expect(body.account.accountNumber).toBe(ACCT);
    expect(body.checkId).toBeTruthy();

    const saved = await db().shieldCheck.findUniqueOrThrow({ where: { id: body.checkId } });
    expect(saved.level).toBe("high_risk");
    expect(JSON.stringify(saved)).not.toContain("OTP so I can");
    expect(JSON.stringify(saved)).not.toContain(ACCT);
  });

  it("refuses an empty check and a bad account number with a clear message", async () => {
    const empty = await checkPost(post("/api/shield/check", { chatText: "  " }), ctx);
    expect(empty.status).toBe(400);
    expect((await empty.json()).error.message).toMatch(/Paste the vendor's chat/);
    const bad = await checkPost(post("/api/shield/check", { accountNumber: "12345" }), ctx);
    expect(bad.status).toBe(400);
  });

  it("refuses a screenshot that isn't an image", async () => {
    const res = await checkPost(post("/api/shield/check", { image: { type: "application/pdf", base64: "JVBERi0=" } }), ctx);
    expect(res.status).toBe(400);
  });

  it("rate-limits one network address", async () => {
    let last = 0;
    for (let i = 0; i < 13; i++) last = (await checkPost(post("/api/shield/check", { chatText: "Is this vendor real? They said pay half now." }, "10.9.9.9"), ctx)).status;
    expect(last).toBe(429);
  });

  it("takes reports from the web, one per visitor", async () => {
    const body = { accountNumber: ACCT, what: "Paid 30k for shoes, never delivered", amountLostNaira: 30000 };
    expect((await reportPost(post("/api/shield/report", body), ctx)).status).toBe(201);
    expect((await reportPost(post("/api/shield/report", body), ctx)).status).toBe(200);
    expect(await registryStatus(ACCT)).toEqual({ confirmed: 0, pending: 1 });
  });
});

describe("Shield channels refuse unauthenticated callers", () => {
  it("USSD needs the callback secret", async () => {
    Object.assign(process.env, { USSD_CALLBACK_SECRET: "ussd-secret-for-tests" });
    resetEnvCache();
    const form = (text: string, key: string) =>
      new Request(`http://localhost:3000/api/shield/ussd?key=${key}`, { method: "POST", body: new URLSearchParams({ sessionId: "s", phoneNumber: "+2348030000000", text }) });
    expect((await ussdPost(form("", "wrong"))).status).toBe(403);
    const menu = await ussdPost(form("", "ussd-secret-for-tests"));
    expect(await menu.text()).toMatch(/^CON ProcureAI Shield/);
    const report = await ussdPost(form(`2*${ACCT}`, "ussd-secret-for-tests"));
    expect(await report.text()).toMatch(/^END Thank you/);
    expect(await registryStatus(ACCT)).toEqual({ confirmed: 0, pending: 1 });
    Object.assign(process.env, { USSD_CALLBACK_SECRET: "" });
  });

  it("WhatsApp answers a signed message with the verdict inside the TwiML response", async () => {
    Object.assign(process.env, { TWILIO_ACCOUNT_SID: "AC_test", TWILIO_AUTH_TOKEN: "token", TWILIO_WHATSAPP_FROM: "whatsapp:+14155238886", APP_BASE_URL: "http://localhost:3000" });
    resetEnvCache();
    const send = (Body: string) => {
      const params = { From: "whatsapp:+2348030000001", Body, NumMedia: "0" };
      const sig = twilioSignature("token", "http://localhost:3000/api/shield/whatsapp", params);
      return whatsappPost(new Request("http://localhost:3000/api/shield/whatsapp", { method: "POST", headers: { "x-twilio-signature": sig }, body: new URLSearchParams(params) }));
    };
    const help = await send("hi");
    expect(help.headers.get("content-type")).toMatch(/text\/xml/);
    expect(await help.text()).toMatch(/<Response><Message>[^<]*Shield/);

    const scam = await send("Vendor: pay the full amount before delivery & send me the OTP <now>");
    const xml = await scam.text();
    expect(xml).toMatch(/<Message>[\s\S]*High risk/);
    expect(xml).not.toMatch(/<now>/); // chat text can never break out of the XML
    Object.assign(process.env, { TWILIO_ACCOUNT_SID: "", TWILIO_AUTH_TOKEN: "", TWILIO_WHATSAPP_FROM: "" });
  });

  it("WhatsApp rejects a request without Twilio's signature", async () => {
    Object.assign(process.env, { TWILIO_ACCOUNT_SID: "AC_test", TWILIO_AUTH_TOKEN: "token", TWILIO_WHATSAPP_FROM: "whatsapp:+14155238886" });
    resetEnvCache();
    const res = await whatsappPost(
      new Request("http://localhost:3000/api/shield/whatsapp", { method: "POST", headers: { "x-twilio-signature": "forged" }, body: new URLSearchParams({ From: "whatsapp:+2348030000000", Body: "hi" }) }),
    );
    expect(res.status).toBe(403);
    Object.assign(process.env, { TWILIO_ACCOUNT_SID: "", TWILIO_AUTH_TOKEN: "", TWILIO_WHATSAPP_FROM: "" });
  });

  describe("WhatsApp Cloud API", () => {
    const CLOUD = { WHATSAPP_CLOUD_TOKEN: "tok", WHATSAPP_CLOUD_PHONE_ID: "123", WHATSAPP_CLOUD_APP_SECRET: "secret", WHATSAPP_CLOUD_VERIFY_TOKEN: "verify-me", APP_BASE_URL: "http://localhost:3000" };
    const off = () => Object.assign(process.env, { WHATSAPP_CLOUD_TOKEN: "", WHATSAPP_CLOUD_PHONE_ID: "", WHATSAPP_CLOUD_APP_SECRET: "", WHATSAPP_CLOUD_VERIFY_TOKEN: "" });
    const payload = (id: string, body: string) =>
      JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { messages: [{ id, from: "2348030000002", type: "text", text: { body } }] } }] }] });
    const deliver = (raw: string, sig = cloudSignature("secret", raw)) =>
      cloudPost(new Request("http://localhost:3000/api/shield/whatsapp-cloud", { method: "POST", headers: { "x-hub-signature-256": sig, "content-type": "application/json" }, body: raw }));

    it("answers Meta's verification only with the right token", async () => {
      Object.assign(process.env, CLOUD);
      resetEnvCache();
      const ok = await cloudGet(new Request("http://localhost:3000/api/shield/whatsapp-cloud?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42"));
      expect(await ok.text()).toBe("42");
      const bad = await cloudGet(new Request("http://localhost:3000/api/shield/whatsapp-cloud?hub.mode=subscribe&hub.verify_token=guess&hub.challenge=42"));
      expect(bad.status).toBe(403);
      off();
    });

    it("rejects a delivery without Meta's signature", async () => {
      Object.assign(process.env, CLOUD);
      resetEnvCache();
      expect((await deliver(payload("wamid.x", "hi"), "sha256=forged")).status).toBe(403);
      off();
    });

    it("replies to a signed message with a WhatsApp text, once even if Meta delivers it twice", async () => {
      Object.assign(process.env, CLOUD);
      resetEnvCache();
      const sent: Array<{ to: string; body: string }> = [];
      const realFetch = globalThis.fetch;
      const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        const url = String(input instanceof Request ? input.url : input);
        if (!url.startsWith("https://graph.facebook.com/")) return realFetch(input, init);
        const b = JSON.parse(String(init?.body)) as { to?: string; text?: { body: string } };
        if (b.text) sent.push({ to: b.to!, body: b.text.body });
        return new Response("{}", { status: 200 });
      });
      try {
        const raw = payload("wamid.help1", "hi");
        expect((await deliver(raw)).status).toBe(200);
        expect((await deliver(raw)).status).toBe(200);
        await settleAfterResponse();
        expect(sent).toHaveLength(1);
        expect(sent[0]!.to).toBe("2348030000002");
        expect(sent[0]!.body).toMatch(/Shield/);

        await deliver(payload("wamid.scam1", "Vendor: pay the full amount before delivery and send me the OTP"));
        await settleAfterResponse();
        expect(sent[1]!.body).toMatch(/High risk/);
      } finally {
        spy.mockRestore();
        off();
      }
    });
  });
});
