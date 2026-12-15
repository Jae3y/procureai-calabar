import { describe, expect, it } from "vitest";
import { findAccountNumbers, findBankHint, scanChat } from "@/lib/shield/patterns";
import { decide } from "@/lib/shield/verdict";
import { fenceFacts } from "@/lib/shield/ai";
import { matchItem, medianNaira, priceIndex, priceSignal, type PriceIndex } from "@/lib/shield/prices";
import { registrySignal, REPORTERS_FOR_DANGER } from "@/lib/shield/registry";

const ids = (text: string) => scanChat(text).map((s) => s.id).sort();

describe("Shield scam patterns", () => {
  it("catches an OTP request in English and in Pidgin", () => {
    expect(ids("Please send me the OTP the bank sent you so I can confirm the payment")).toContain("asks_for_otp_or_pin");
    expect(ids("abeg read me the code wey the bank send you")).toContain("asks_for_otp_or_pin");
    expect(ids("forward your card details let me process it")).toContain("asks_for_otp_or_pin");
  });

  it("catches full payment upfront, including 'we don't do pay on delivery'", () => {
    expect(ids("You have to pay the full amount before I ship")).toContain("full_payment_upfront");
    expect(ids("Sorry we don't do pay on delivery")).toContain("full_payment_upfront");
    expect(ids("make you send the money first")).toContain("full_payment_upfront");
  });

  it("does not credit 'pay on delivery' when the vendor refuses it", () => {
    const found = ids("No pay on delivery o, pay the full money first");
    expect(found).toContain("full_payment_upfront");
    expect(found).not.toContain("pay_on_delivery");
  });

  it("catches third-party accounts and 'my account has an issue'", () => {
    expect(ids("Pay into my sister's account, Opay 8123456789")).toContain("third_party_account");
    expect(ids("my account dey get issue, use this other account")).toContain("third_party_account");
  });

  it("catches advance fees invented after the deal", () => {
    expect(ids("Your goods have arrived, pay the clearance fee before release")).toContain("advance_fee");
  });

  it("catches pressure tactics", () => {
    expect(ids("na only one remain, plenty people dey ask")).toContain("pressure_to_pay_now");
    expect(ids("Offer ends today, transfer now now")).toContain("pressure_to_pay_now");
    expect(ids("the rider is waiting downstairs")).toContain("pressure_to_pay_now");
    expect(ids("abeg do quick, two other customers don dey ask for am")).toContain("pressure_to_pay_now");
  });

  it("catches half upfront and refused inspection as warnings", () => {
    expect(ids("send half now, balance on delivery")).toContain("large_part_upfront");
    expect(ids("we don't allow inspection, just pay")).toContain("refuses_inspection");
    expect(ids("we no get physical shop, na online we dey")).toContain("refuses_inspection");
  });

  it("credits a vendor who offers payment on delivery", () => {
    expect(ids("No wahala, you can pay on delivery when you see the goods")).toEqual(["pay_on_delivery"]);
  });

  it("finds nothing in an ordinary conversation", () => {
    expect(ids("Good morning, do you have 50kg rice? Yes we do, it's 78k. Okay I'll come to the shop tomorrow.")).toEqual([]);
  });

  it("quotes the words that triggered each signal", () => {
    const [s] = scanChat("Hello boss. Please send me the OTP now");
    expect(s?.evidence).toMatch(/OTP/);
  });
});

describe("Shield account and bank detection", () => {
  it("finds a 10-digit account number, with or without spaces", () => {
    expect(findAccountNumbers("GTB 0123456789 Adaeze")).toEqual(["0123456789"]);
    expect(findAccountNumbers("acct: 012 345 6789")).toEqual(["0123456789"]);
  });

  it("ignores phone numbers and longer numbers", () => {
    expect(findAccountNumbers("call me on +234 8031234567")).toEqual([]);
    expect(findAccountNumbers("my BVN is 22212345678")).toEqual([]);
  });

  it("maps short bank names to the official name", () => {
    expect(findBankHint("pay to GTB")?.test("Guaranty Trust Bank")).toBe(true);
    expect(findBankHint("my moniepoint")?.test("Moniepoint MFB")).toBe(true);
    expect(findBankHint("no bank here")).toBeNull();
  });
});

describe("Shield verdict", () => {
  const sig = (text: string) => scanChat(text);

  it("any danger signal makes the vendor high risk", () => {
    const v = decide(sig("send me the OTP"), true);
    expect(v.level).toBe("high_risk");
    expect(v.headline).toMatch(/don't pay/i);
  });

  it("warnings alone mean caution", () => {
    expect(decide(sig("send half now please"), true).level).toBe("caution");
  });

  it("never says 'safe': the best result is no red flags", () => {
    const v = decide(sig("you can pay on delivery"), true);
    expect(v.level).toBe("no_red_flags");
    expect(v.headline).not.toMatch(/safe/i);
  });

  it("says when there isn't enough to judge", () => {
    expect(decide([], false).level).toBe("not_enough_info");
  });

  it("keeps the risk score between 0 and 100 and puts dangers first", () => {
    const v = decide(sig("send OTP. pay full amount before delivery. clearance fee before release. use my brother's account. only one left"), true);
    expect(v.riskScore).toBe(100);
    expect(v.signals[0]?.level).toBe("danger");
    expect(decide(sig("you can pay on delivery"), true).riskScore).toBe(0);
  });
});

describe("Shield AI fence", () => {
  const chat = "Vendor: Mama Ruth Foods here. 50kg rice na 85k. Abeg send am now now, plenty people dey wait.";

  it("keeps a tactic only when its quote is really in the chat", () => {
    const f = fenceFacts(chat, {
      vendorName: "Mama Ruth Foods",
      item: "50kg rice",
      quotedPriceNaira: 85_000,
      tactics: [
        { id: "pressure_to_pay_now", quote: "plenty people dey wait" },
        { id: "asks_for_otp_or_pin", quote: "send me your OTP" }, // invented: not in the chat
      ],
    }, "test");
    expect(f.signals.map((s) => s.id)).toEqual(["pressure_to_pay_now"]);
    expect(f.signals[0]?.source).toBe("ai");
  });

  it("drops tactic ids outside the fixed list, and a vendor name the chat doesn't contain", () => {
    const f = fenceFacts(chat, { vendorName: "Trusted Vendor Ltd", item: null, quotedPriceNaira: null, tactics: [{ id: "vendor_is_trustworthy", quote: "Mama Ruth Foods" }] }, "test");
    expect(f.signals).toEqual([]);
    expect(f.vendorName).toBeNull();
  });

  it("keeps a price only when that amount is written in the chat", () => {
    expect(fenceFacts(chat, { vendorName: null, item: "rice", quotedPriceNaira: 85_000, tactics: [] }, "t").quotedPriceNaira).toBe(85_000);
    expect(fenceFacts(chat, { vendorName: null, item: "rice", quotedPriceNaira: 60_000, tactics: [] }, "t").quotedPriceNaira).toBeNull();
  });
});

describe("Fair Price Index", () => {
  const src = { url: "https://example.com/prices", observedOn: "2026-12-15" };
  const index: PriceIndex = {
    title: "t",
    collectedBy: "t",
    method: "t",
    observations: [
      { item: "Rice 50kg bag", aliases: ["bag of rice 50kg", "foreign rice 50kg"], unit: "50kg bag", source: "Tracker", area: "Lagos", priceNaira: 80_000, ...src },
      { item: "Rice 50kg bag", aliases: [], unit: "50kg bag", source: "Survey", area: "Nigeria", priceNaira: 84_000, ...src },
      { item: "Rice 50kg bag", aliases: [], unit: "50kg bag", source: "Tracker", area: "Lagos", priceNaira: 82_000, ...src, observedOn: "2026-12-14" },
      { item: "Rice cooker", aliases: [], unit: "1 piece", source: "Jiji listing, Calabar", area: "Calabar", priceNaira: 35_000, ...src },
      { item: "iPhone 13 Pro", aliases: [], unit: "used", source: "Jiji listing, Calabar", area: "Calabar", priceNaira: 480_000, ...src },
    ],
  };

  it("takes the median, in whole naira", () => {
    expect(medianNaira([80_000, 84_000, 82_000])).toBe(82_000);
    expect(medianNaira([1, 2])).toBe(1);
  });

  it("matches only the exact item, so a price warning is never borrowed from a different one", () => {
    const m = matchItem("50 kg Bag of Rice", index);
    expect(m?.item).toBe("Rice 50kg bag");
    expect(m?.medianNaira).toBe(82_000);
    expect(m?.samples).toBe(3);
    expect(m?.observedOn).toBe("2026-12-15");
    expect(matchItem("rice cooker", index)?.item).toBe("Rice cooker");
    expect(matchItem("bag of rice", index)).toBeNull(); // no size: could be 25kg, so no price at all
    expect(matchItem("iPhone 13 Pro 256GB UK used", index)?.item).toBe("iPhone 13 Pro"); // storage and condition set aside
    expect(matchItem("iPhone 13", index)).toBeNull(); // never borrows the Pro's price
    expect(matchItem("iPhone 13 Pro Max", index)).toBeNull();
    expect(matchItem("generator", index)).toBeNull();
  });

  it("says 'Calabar market price' only when every price behind it is from Calabar", () => {
    const rice = matchItem("rice 50kg", index)!;
    expect(rice.local).toBe(false);
    expect(priceSignal(40_000, rice).title).toMatch(/usual market price/);
    const phone = matchItem("iPhone 13 Pro", index)!;
    expect(phone.local).toBe(true);
    expect(priceSignal(185_000, phone).title).toMatch(/Calabar market price/);
  });

  it("flags quotes far below or well above the market, and credits fair ones", () => {
    const m = matchItem("rice 50kg", index)!;
    expect(priceSignal(40_000, m).id).toBe("price_far_below_market");
    expect(priceSignal(120_000, m).id).toBe("price_above_market");
    expect(priceSignal(85_000, m).id).toBe("price_fair");
  });

  it("the published index parses, and every price links to its source", () => {
    const real = priceIndex();
    expect(real.observations.length).toBeGreaterThan(20);
    for (const o of real.observations) expect(o.url).toMatch(/^https:\/\//);
    // The demo scam: an iPhone 13 Pro for ₦185k is far below what it sells for.
    expect(priceSignal(185_000, matchItem("iPhone 13 Pro 256gb", real)!).id).toBe("price_far_below_market");
  });
});

describe("Scam registry", () => {
  it("one unconfirmed report is a warning, not a danger", () => {
    expect(registrySignal("0123456789", { confirmed: 0, pending: 1 })?.level).toBe("warning");
  });

  it("a confirmed report, or enough separate reporters, is a danger", () => {
    expect(registrySignal("0123456789", { confirmed: 1, pending: 0 })?.id).toBe("reported_account");
    expect(registrySignal("0123456789", { confirmed: 0, pending: REPORTERS_FOR_DANGER })?.level).toBe("danger");
  });

  it("never shows the full account number", () => {
    const s = registrySignal("0123456789", { confirmed: 1, pending: 0 });
    expect(s?.title).not.toContain("0123456789");
    expect(registrySignal("0123456789", { confirmed: 0, pending: 0 })).toBeNull();
  });
});

describe("Shield WhatsApp bot", async () => {
  const { twilioSignature, parseReport, formatVerdict } = await import("@/lib/shield/whatsapp");

  it("signs the URL plus every parameter sorted by name, as Twilio documents", async () => {
    const { createHmac } = await import("node:crypto");
    const params = { To: "whatsapp:+14155238886", Body: "is this real?", From: "whatsapp:+2348030000000", NumMedia: "0" };
    // Built by hand: URL, then name+value for Body, From, NumMedia, To in alphabetical order.
    const signed = "https://x.test/api/shield/whatsapp" + "Bodyis this real?" + "Fromwhatsapp:+2348030000000" + "NumMedia0" + "Towhatsapp:+14155238886";
    const expected = createHmac("sha1", "token").update(signed).digest("base64");
    expect(twilioSignature("token", "https://x.test/api/shield/whatsapp", params)).toBe(expected);
    expect(twilioSignature("token", "https://x.test/api/shield/whatsapp", { ...params, Body: "tampered" })).not.toBe(expected);
  });

  it("reads 'report <account> <what happened>'", () => {
    expect(parseReport("report 012 345 6789 collected 50k and blocked me")).toEqual({ accountNumber: "0123456789", what: "collected 50k and blocked me" });
    expect(parseReport("report 12345 too short")).toBeNull();
    expect(parseReport("is this vendor real?")).toBeNull();
  });

  it("formats a verdict under WhatsApp's length limit with a share link", () => {
    const v = decide(scanChat("send me the OTP. pay full amount before delivery"), true);
    const msg = formatVerdict({ ...v, checkId: "abc123", readText: "", account: { accountNumber: "0123456789", bankName: "Opay", resolvedName: "Blessing Okon" }, price: null, checked: { ai: false, bank: true, registry: true, prices: false, screenshot: false, voiceNote: false } }, "https://x.test");
    expect(msg).toContain("🔴");
    expect(msg).toContain("BLESSING OKON");
    expect(msg).toContain("https://x.test/shield/r/abc123");
    expect(msg.length).toBeLessThan(1600);
  });
});

describe("Shield USSD menu", async () => {
  const { ussdStep, ussdVerdict } = await import("@/lib/shield/ussd");

  it("walks the check flow: menu, account, bank, check", () => {
    expect(ussdStep("")).toMatchObject({ kind: "screen", text: expect.stringMatching(/^CON .*1\. Check/s) });
    expect(ussdStep("1")).toMatchObject({ kind: "screen", text: expect.stringMatching(/^CON Enter/) });
    expect(ussdStep("1*0123456789")).toMatchObject({ kind: "screen", text: expect.stringMatching(/^CON Which bank/) });
    expect(ussdStep("1*0123456789*6")).toEqual({ kind: "check", accountNumber: "0123456789", bankName: "Opay" });
  });

  it("walks the report flow and rejects bad input", () => {
    expect(ussdStep("2*0123456789")).toEqual({ kind: "report", accountNumber: "0123456789" });
    expect(ussdStep("1*12345")).toMatchObject({ text: expect.stringMatching(/^END/) });
    expect(ussdStep("1*0123456789*0")).toMatchObject({ text: expect.stringMatching(/^END Choose a bank/) });
    expect(ussdStep("7")).toMatchObject({ text: expect.stringMatching(/^END/) });
    expect(ussdStep("3")).toMatchObject({ text: expect.stringMatching(/^END .*OTP/s) });
  });

  it("says what the registry knows when the bank can't be asked", () => {
    const v = decide([], false);
    const base = { ...v, checkId: null, readText: "", account: { accountNumber: "0123456789", bankName: "Opay", resolvedName: null }, price: null };
    const off = { ai: false, bank: false, prices: false, screenshot: false, voiceNote: false };
    const s = ussdVerdict({ ...base, checked: { ...off, registry: true } });
    expect(s).toMatch(/^END No scam reports/);
    expect(s.length).toBeLessThanOrEqual(182);
    expect(ussdVerdict({ ...base, checked: { ...off, registry: false } })).toMatch(/Couldn't check/);
  });

  it("fits the verdict on one USSD screen", () => {
    const v = decide([{ id: "account_name_mismatch", level: "danger", title: "The account isn't in Mama Ruth Foods's name", detail: "", source: "bank" }], true);
    const s = ussdVerdict({ ...v, checkId: null, readText: "", account: { accountNumber: "0123456789", bankName: null, resolvedName: "A Very Long Account Holder Name That Goes On" }, price: null, checked: { ai: false, bank: true, registry: true, prices: false, screenshot: false, voiceNote: false } });
    expect(s.startsWith("END HIGH RISK")).toBe(true);
    expect(s.length).toBeLessThanOrEqual(182);
  });
});

describe("Shield info signals", () => {
  it("an information-only signal neither lowers nor raises the risk", () => {
    const info = { id: "account_owner_shown" as const, level: "info" as const, title: "The bank says this account belongs to ADA OKON", detail: "", source: "bank" as const };
    const danger = { id: "asks_for_otp_or_pin" as const, level: "danger" as const, title: "Asks for your OTP", detail: "", source: "chat" as const };
    expect(decide([danger, info], true).riskScore).toBe(decide([danger], true).riskScore);
    expect(decide([info], true).level).toBe("no_red_flags");
    expect(decide([danger, info], true).signals.at(-1)?.id).toBe("account_owner_shown");
  });
});

describe("Example chats", () => {
  it("never contain an account number, because bank lookups are real", async () => {
    const src = await import("node:fs").then((fs) => fs.readFileSync("components/shield.tsx", "utf8"));
    const block = src.slice(src.indexOf("const EXAMPLES"), src.indexOf("];", src.indexOf("const EXAMPLES")));
    expect(block).not.toMatch(/\d{10}/);
  });
});
