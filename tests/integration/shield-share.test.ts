import { beforeEach, describe, expect, it } from "vitest";
import { POST as sharePost } from "@/app/api/shield/share/route";
import { DELETE as shareDelete } from "@/app/api/shield/share/[id]/route";
import { GET as ogGet } from "@/app/shield/r/[id]/og/route";
import { db } from "@/lib/db";
import { createShare, getPublicVerdict } from "@/lib/shield/share";
import { pruneHousekeeping } from "@/lib/worker/housekeeping";

const none = { params: Promise.resolve({}) };
const post = (body: unknown, ip = "10.1.1.1") =>
  new Request("http://localhost/api/shield/share", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });
const del = (id: string, token: string) =>
  shareDelete(new Request(`http://localhost/api/shield/share/${id}`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }), { params: Promise.resolve({ id }) });

const PRICE = { item: "Rice", quotedNaira: 40_000, medianNaira: 90_000, unit: "50 kg bag", market: "Watt Market", observedOn: "2026-12-01" };

async function saveCheck() {
  return db().shieldCheck.create({
    data: {
      channel: "web",
      level: "high_risk",
      riskScore: 90,
      signals: [
        { id: "account_name_mismatch", level: "danger", title: "The account isn't in Ada Stores's name" },
        { id: "price_far_below_market", level: "warning", title: "₦40,000 is far below the Calabar market price" },
      ],
      price: PRICE,
    },
  });
}

beforeEach(async () => {
  await db().sharedVerdict.deleteMany();
  await db().rateLimit.deleteMany();
});

describe("shared Shield verdicts", () => {
  it("makes a redacted, unguessable link with the flags and the price comparison", async () => {
    const check = await saveCheck();
    const res = await sharePost(post({ checkId: check.id }), none);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(body.id).not.toBe(check.id);
    expect(body.deleteToken).toBeTruthy();

    const v = await getPublicVerdict(body.id);
    expect(v?.level).toBe("high_risk");
    expect(v?.price).toEqual(PRICE);
    const text = JSON.stringify(v);
    expect(text).not.toContain("Ada");
    expect(text).not.toContain(check.id);
    const stored = await db().sharedVerdict.findUniqueOrThrow({ where: { id: body.id } });
    expect(JSON.stringify(stored)).not.toContain(body.deleteToken);
  });

  it("returns the same link for the same check, without a second delete token", async () => {
    const check = await saveCheck();
    const first = await createShare(check.id);
    const again = await createShare(check.id);
    expect(again.id).toBe(first.id);
    expect(again.deleteToken).toBeNull();
  });

  it("refuses a check that does not exist", async () => {
    expect((await sharePost(post({ checkId: "does-not-exist-1234" }), none)).status).toBe(404);
  });

  it("is removed by its owner's token and by nobody else", async () => {
    const s = await createShare((await saveCheck()).id);
    expect((await del(s.id, "wrong-token-wrong-token")).status).toBe(404);
    expect(await getPublicVerdict(s.id)).not.toBeNull();
    expect((await del(s.id, s.deleteToken!)).status).toBe(200);
    expect(await getPublicVerdict(s.id)).toBeNull();
  });

  it("stops serving at expiry and housekeeping removes the row", async () => {
    const s = await createShare((await saveCheck()).id);
    await db().sharedVerdict.update({ where: { id: s.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await getPublicVerdict(s.id)).toBeNull();
    expect((await pruneHousekeeping()).sharedVerdicts).toBeGreaterThanOrEqual(1);
    expect(await db().sharedVerdict.count({ where: { id: s.id } })).toBe(0);
  });

  it("serves an old check-id link redacted, and ignores malformed ids", async () => {
    const check = await saveCheck();
    const v = await getPublicVerdict(check.id);
    expect(JSON.stringify(v)).not.toContain("Ada");
    expect(await getPublicVerdict("short")).toBeNull();
    expect(await getPublicVerdict("../../etc/passwd")).toBeNull();
  });

  it("rate-limits link creation per network address", async () => {
    const check = await saveCheck();
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await sharePost(post({ checkId: check.id }, "10.2.2.2"), none)).status;
    expect(last).toBe(429);
  });

  it("draws a preview image for a live link and for a missing one", async () => {
    const s = await createShare((await saveCheck()).id);
    const ok = await ogGet(new Request("http://localhost/x"), { params: Promise.resolve({ id: s.id }) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/png");
    const gone = await ogGet(new Request("http://localhost/x"), { params: Promise.resolve({ id: "AAAAAAAAAAAA" }) });
    expect(gone.status).toBe(200);
  });
});
