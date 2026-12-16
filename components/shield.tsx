"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { shrinkPhoto } from "./evidence";
import { BankPicker } from "./vendor-join";
import { PRACTICE_ACCOUNT } from "@/lib/shield/practice";
import { safeReply } from "@/lib/shield/reply";
import { POINTS } from "@/lib/shield/verdict";
import { audioTypeFor } from "@/lib/shield/audio-type";
import type { ShieldResult, Signal, VerdictLevel } from "@/lib/shield/types";

/**
 * Example chats for people who want to see Shield work before pasting their own. Invented, and labelled as examples.
 * The only account number used is the payment provider's test account: an invented number can belong to a real person.
 */
const EXAMPLES: Array<{ label: string; text: string; account?: string; vendor?: string }> = [
  {
    label: "Phone deal on Instagram",
    text: "Vendor: Good evening dear, iPhone 13 Pro 256gb UK used is 185k only. Last one remaining, plenty people dey ask.\nBuyer: Can I pay on delivery? I'm at Marian.\nVendor: We don't do pay on delivery o. Pay the full amount first then our dispatch rider bring am same day.\nVendor: My account get small issue, pay into my sister account. Na Opay, Blessing Okon. I go send you the number now.",
  },
  {
    label: "Rice supplier",
    text: "Vendor: Mama Ruth Foods, Watt Market. 50kg bag of rice na 62k per bag.\nBuyer: I want 5 bags, can you deliver to Ekorinim?\nVendor: Yes. Delivery na 3k. You fit pay when e reach, check the bags first.",
  },
  {
    label: "Goods 'held at customs'",
    text: "Vendor: Your generator has arrived Lagos but it is held at customs. You need to pay clearance fee of 45,000 before release. Send it now now so the driver can move today.",
  },
  {
    label: "Account in another name",
    text: "Vendor: Mama Ruth Foods, Watt Market. Your 2 bags of rice are ready.\nBuyer: Can I pay on delivery?\nVendor: Yes, check the bags first, then transfer to the account I sent you.",
    account: PRACTICE_ACCOUNT.number,
    vendor: "Mama Ruth Foods",
  },
];

const LEVEL_STYLE: Record<VerdictLevel, { bg: string; fg: string; label: string }> = {
  high_risk: { bg: "var(--red)", fg: "var(--paper)", label: "High risk" },
  caution: { bg: "var(--amber)", fg: "var(--ink)", label: "Caution" },
  no_red_flags: { bg: "var(--green)", fg: "var(--paper)", label: "No red flags" },
  not_enough_info: { bg: "var(--pending)", fg: "var(--ink)", label: "Not enough info" },
};

const SIGNAL_MARK: Record<Signal["level"], { mark: string; color: string }> = {
  danger: { mark: "✕", color: "var(--red)" },
  warning: { mark: "!", color: "var(--amber-ink)" },
  good: { mark: "✓", color: "var(--green)" },
  info: { mark: "i", color: "var(--muted)" },
};

const SOURCE_LABEL: Record<Signal["source"], string> = {
  chat: "Found in the chat",
  ai: "Found in the chat by AI",
  bank: "From the bank",
  registry: "From the scam registry",
  number: "Worked out from the account number",
  prices: "From the Fair Price Index (published prices)",
};

async function fileToBase64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function ShieldChecker({ banks, testBank, stats }: { banks: Array<{ name: string; code: string }>; testBank: boolean; stats: { checks: number; highRisk: number; reportedAccounts: number } | null }) {
  const [chatText, setChatText] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [image, setImage] = useState<{ type: string; base64: string; name: string } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [audio, setAudio] = useState<{ type: string; base64: string; filename: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ShieldResult | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  async function onImage(file: File | undefined) {
    setError(null);
    if (!file) return setImage(null);
    try {
      const p = await shrinkPhoto(file);
      setImage({ ...p, name: file.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : "That screenshot couldn't be read.");
    }
  }

  async function onAudio(file: File | undefined) {
    setError(null);
    if (!file) return setAudio(null);
    if (file.size > 3_000_000) return setError("That voice note is too long. Voice notes up to about 3 minutes work.");
    const type = audioTypeFor(file.type, file.name);
    setAudio({ type, base64: await fileToBase64(file), filename: file.name.replace(/\.opus$/i, ".ogg") });
  }

  function tryExample(ex: (typeof EXAMPLES)[number]) {
    setChatText(ex.text);
    setAccountNumber(ex.account ?? "");
    setVendorName(ex.vendor ?? "");
    setBankCode("");
    setMoreOpen(Boolean(ex.account));
  }

  async function check() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/shield/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatText, accountNumber, bankCode, vendorName, image: image && { type: image.type, base64: image.base64 }, audio }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Shield couldn't check that. Try again.");
      setResult(body as ShieldResult);
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Shield couldn't check that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const empty = !chatText.trim() && !image && !audio && !accountNumber.trim();

  return (
    <div className="shield">
      <section className="shield-intro">
        <p className="eyebrow">ProcureAI Shield · free, no sign-up</p>
        <h1 className="account-title">Check a vendor before you pay</h1>
        <p className="note" style={{ fontSize: 19 }}>
          Paste the chat, upload a screenshot or voice note, or enter the account number they gave you. Shield looks for the tricks
          scammers use in Calabar and across Nigeria, checks the account with the bank, and tells you why.
        </p>
        {stats && stats.checks > 0 ? (
          <p className="note">
            {stats.checks.toLocaleString("en-NG")} checks so far · {stats.highRisk.toLocaleString("en-NG")} flagged high risk ·{" "}
            {stats.reportedAccounts.toLocaleString("en-NG")} accounts reported
          </p>
        ) : null}
      </section>

      <section className="shield-form" aria-label="What to check">
        <div className="field">
          <label htmlFor="shield-chat">The vendor&apos;s chat</label>
          <textarea
            id="shield-chat"
            className="input shield-textarea"
            placeholder="Paste the conversation here, from Instagram, Facebook, Jiji or SMS…"
            value={chatText}
            maxLength={8000}
            onChange={(e) => setChatText(e.target.value)}
          />
          <div className="chip-row" aria-label="Examples">
            <span className="note" style={{ fontSize: 14, alignSelf: "center" }}>
              Try an example:
            </span>
            {EXAMPLES.map((ex) => (
              <button key={ex.label} type="button" className="chip" onClick={() => tryExample(ex)}>
                {ex.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="shield-shot">Screenshot of the chat (optional)</label>
            <input id="shield-shot" type="file" accept="image/png,image/jpeg,image/webp" className="shield-file" onChange={(e) => void onImage(e.target.files?.[0])} />
            {image ? <span className="note" style={{ fontSize: 14 }}>Added: {image.name}</span> : null}
          </div>
          <div className="field">
            <label htmlFor="shield-voice">Vendor&apos;s voice note (optional)</label>
            <input id="shield-voice" type="file" accept="audio/*,.opus,.ogg,.m4a" className="shield-file" onChange={(e) => void onAudio(e.target.files?.[0])} />
            {audio ? <span className="note" style={{ fontSize: 14 }}>Added: {audio.filename}</span> : null}
          </div>
        </div>

        <details className="shield-more" open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
          <summary>Add the account number and vendor name</summary>
          <div className="field-row" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="shield-acct">Account number</label>
              <input id="shield-acct" className="input mono" inputMode="numeric" placeholder="10 digits" value={accountNumber} maxLength={14} onChange={(e) => setAccountNumber(e.target.value)} />
              {accountNumber === PRACTICE_ACCOUNT.number ? <span className="note" style={{ fontSize: 14 }}>A test account. It belongs to nobody.</span> : null}
            </div>
            <div className="field">
              <label htmlFor="shield-name">Business or person they say they are</label>
              <input id="shield-name" className="input" placeholder="e.g. Mama Ruth Foods" value={vendorName} maxLength={120} onChange={(e) => setVendorName(e.target.value)} />
            </div>
          </div>
          {banks.length > 0 ? (
            <div className="field" style={{ marginTop: 16 }}>
              <label>Bank</label>
              <BankPicker banks={banks} value={bankCode} onChange={setBankCode} invalid={false} />
            </div>
          ) : null}
          {testBank ? (
            <p className="note" style={{ fontSize: 14, marginTop: 16 }}>
              Test mode: the bank tells Shield the name on only a few real accounts a day. The practice account{" "}
              <button type="button" className="btn-text" onClick={() => setAccountNumber(PRACTICE_ACCOUNT.number)}>
                {PRACTICE_ACCOUNT.number}
              </button>{" "}
              always works. Every other check runs in full.
            </p>
          ) : null}
        </details>

        {error ? (
          <p role="alert" className="shield-error">
            {error}
          </p>
        ) : null}
        <button type="button" className="btn btn-lg" disabled={busy || empty} onClick={() => void check()}>
          {busy ? "Checking…" : "Check this vendor"}
        </button>
        <p className="note" style={{ fontSize: 14 }}>
          Shield doesn&apos;t keep your chat, screenshot, voice note or the account number. It saves only the verdict, so it can be shared.
        </p>
      </section>

      <div ref={resultRef} className="shield-anchor">{result ? <ShieldVerdict result={result} /> : null}</div>

      <p className="note">
        <Link href="/shield/watch">Scam watch: the tricks Shield finds most</Link> · <Link href="/shield/accuracy">How accurate is Shield?</Link> ·{" "}
        <Link href="/shield/ussd">Shield on any phone</Link> · <Link href="/shield/api">Use Shield in your own app</Link>
      </p>
    </div>
  );
}

export function VerdictBanner({ level, headline, riskScore }: { level: VerdictLevel; headline: string; riskScore: number }) {
  const s = LEVEL_STYLE[level];
  return (
    <div className="shield-banner" style={{ background: s.bg, color: s.fg }}>
      <span className="shield-banner-label">{s.label}</span>
      <strong className="shield-banner-head">{headline}</strong>
      {level !== "not_enough_info" ? <span className="shield-banner-score">Risk {riskScore}/100</span> : null}
    </div>
  );
}

/** The chat with the words behind each signal marked, so the buyer sees the trick where it happened. */
function MarkedChat({ text, signals }: { text: string; signals: Signal[] }) {
  const spans: Array<{ start: number; end: number; signal: Signal }> = [];
  for (const signal of signals) {
    const start = signal.match ? text.indexOf(signal.match) : -1;
    if (start < 0) continue;
    const end = start + signal.match!.length;
    // Signals come most serious first, so when two overlap the more serious one keeps the mark.
    if (!spans.some((s) => start < s.end && end > s.start)) spans.push({ start, end, signal });
  }
  spans.sort((a, b) => a.start - b.start);
  if (spans.length === 0) return null;
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const { start, end, signal } of spans) {
    parts.push(text.slice(at, start));
    parts.push(
      <mark key={start} data-level={signal.level} title={signal.title}>
        {text.slice(start, end)}
      </mark>,
    );
    at = end;
  }
  parts.push(text.slice(at));
  return (
    <>
      <h2 className="shield-h2">Where Shield found it</h2>
      <p className="shield-chat">{parts}</p>
    </>
  );
}

/** A message the buyer can send back, made from the warning signs. */
function ReplyCard({ reply }: { reply: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <div className="shield-reply">
      <h2 className="shield-h2">Send this back to the vendor</h2>
      <p>{reply}</p>
      <button type="button" className="btn-2" onClick={() => void navigator.clipboard.writeText(reply).then(() => setState("copied"), () => setState("failed"))}>
        {state === "copied" ? "Message copied" : "Copy message"}
      </button>
      <span className="note" style={{ fontSize: 14 }} role="status">
        {state === "failed" ? "Couldn't copy it. Select the message and copy it by hand." : "A genuine vendor can answer these easily. If they refuse or get angry, walk away."}
      </span>
    </div>
  );
}

export function SignalList({ signals, showPoints = false }: { showPoints?: boolean; signals: Array<Pick<Signal, "level" | "title"> & Partial<Pick<Signal, "detail" | "evidence" | "source">>> }) {
  if (signals.length === 0) return null;
  return (
    <ul className="shield-signals">
      {signals.map((s, i) => (
        <li key={i}>
          <span className="shield-mark" style={{ color: SIGNAL_MARK[s.level].color, borderColor: SIGNAL_MARK[s.level].color }} aria-hidden>
            {SIGNAL_MARK[s.level].mark}
          </span>
          <div>
            {showPoints && POINTS[s.level] !== 0 ? (
              <span className="shield-points" style={{ color: SIGNAL_MARK[s.level].color }} aria-label={`${POINTS[s.level]} risk points`}>
                {POINTS[s.level] > 0 ? `+${POINTS[s.level]}` : `−${Math.abs(POINTS[s.level])}`}
              </span>
            ) : null}
            <strong>{s.title}</strong>
            {s.detail ? <p className="note" style={{ margin: "4px 0 0", fontSize: 16 }}>{s.detail}</p> : null}
            {s.evidence ? <blockquote className="shield-quote">“{s.evidence}”</blockquote> : null}
            {s.source ? <span className="note" style={{ fontSize: 13 }}>{SOURCE_LABEL[s.source]}</span> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function ShieldVerdict({ result }: { result: ShieldResult }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [link, setLink] = useState<{ id: string; url: string; token: string | null } | null>(null);
  const [removed, setRemoved] = useState(false);
  const canShare = Boolean(result.checkId);
  const reply = safeReply(result.level, result.signals);
  const marked = result.signals.some((s) => s.match && result.readText.includes(s.match));
  const notChecked = [
    !result.checked.ai && "AI reading of the chat (fixed scam patterns still ran)",
    result.account && !result.checked.bank && "the name on the account (the bank couldn't be asked just now)",
    !result.price && "the price (no priced item from the Fair Price Index was found in the chat)",
  ].filter(Boolean) as string[];

  /** Makes the public link on first use (the server builds a redacted copy), then shares it or copies it. */
  async function share() {
    if (!result.checkId || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      let current = link;
      if (!current) {
        const res = await fetch("/api/shield/share", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ checkId: result.checkId }),
        });
        const body = (await res.json().catch(() => null)) as { id?: string; path?: string; deleteToken?: string | null; error?: { message?: string } } | null;
        if (!res.ok || !body?.id || !body.path) {
          setProblem(body?.error?.message ?? "Couldn't make the link. Try again in a moment.");
          return;
        }
        current = { id: body.id, url: `${window.location.origin}${body.path}`, token: body.deleteToken ?? null };
        setLink(current);
      }
      const text = `ProcureAI Shield checked a vendor: ${result.headline}.`;
      // Phones get their own share sheet. On a computer the link is shown and copied, which is what people expect there.
      if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
        try {
          await navigator.share({ title: "ProcureAI Shield", text, url: current.url });
          return;
        } catch (err) {
          // Closing the share sheet is a choice, not a failure. Any other refusal falls back to copying.
          if (err instanceof DOMException && err.name === "AbortError") return;
        }
      }
      // The link is already on the page, so copying must not hold the button: a browser may sit on a permission prompt.
      void navigator.clipboard.writeText(`${text} ${current.url}`).then(
        () => setCopied(true),
        () => setProblem("Couldn't copy the link. Select the address and copy it by hand."),
      );
    } catch {
      setProblem("Couldn't make the link. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!link?.token) return;
    const res = await fetch(`/api/shield/share/${link.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: link.token }),
    });
    if (res.ok || res.status === 404) {
      setRemoved(true);
      setLink(null);
      setCopied(false);
    } else {
      setProblem("Couldn't remove the link. Try again in a moment.");
    }
  }

  return (
    <section className="shield-result" aria-live="polite">
      <VerdictBanner level={result.level} headline={result.headline} riskScore={result.riskScore} />

      {result.account ? (
        <p className="shield-account">
          Account <span className="mono">{result.account.accountNumber}</span>
          {result.account.bankName ? ` at ${result.account.bankName}` : ""}
          {result.account.resolvedName ? (
            <>
              {" "}
              belongs to <strong>{result.account.resolvedName.toUpperCase()}</strong>
            </>
          ) : null}
        </p>
      ) : null}

      <SignalList signals={result.signals} showPoints />
      {result.signals.some((s) => POINTS[s.level] !== 0) ? (
        <p className="note" style={{ fontSize: 14, margin: 0 }}>
          The score adds up the points above, between 0 and 100. Fixed rules decide it, not AI, so the same signs always give the same score.
        </p>
      ) : null}

      <MarkedChat text={result.readText} signals={result.signals} />

      <h2 className="shield-h2">What to do</h2>
      <ol className="shield-advice">
        {result.advice.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ol>

      {reply ? <ReplyCard reply={reply} /> : null}

      {notChecked.length > 0 ? <p className="note" style={{ fontSize: 14 }}>Not checked this time: {notChecked.join("; ")}.</p> : null}

      {(result.checked.screenshot || result.checked.voiceNote) && !marked ? (
        <details className="shield-more">
          <summary>What Shield read from your {result.checked.voiceNote ? "voice note" : "screenshot"}</summary>
          <pre className="shield-read">{result.readText}</pre>
        </details>
      ) : null}

      <div className="shield-actions">
        {canShare ? (
          <button type="button" className="btn-2" disabled={busy} onClick={() => void share()}>
            {copied ? "Link copied" : busy ? "Making the link…" : link ? "Copy the link again" : result.level === "high_risk" || result.level === "caution" ? "Share this warning" : "Share this result"}
          </button>
        ) : null}
        <Link href="/buy" className="btn btn-sm">
          Pay a vendor safely with ProcureAI
        </Link>
      </div>

      {link ? (
        <p className="shield-link" style={{ margin: 0 }}>
          <a href={link.url} target="_blank" rel="noreferrer">
            {link.url.replace(/^https?:\/\//, "")}
          </a>
        </p>
      ) : null}
      {link?.token ? (
        <p className="note" style={{ fontSize: 14 }}>
          Your link works for 30 days and shows only the verdict, never the chat or the account number.{" "}
          <button type="button" className="btn-text" onClick={() => void remove()}>
            Remove this link
          </button>
        </p>
      ) : null}
      {removed ? <p className="note" style={{ fontSize: 14 }}>The link has been removed.</p> : null}
      {problem ? (
        <p role="alert" className="shield-error">
          {problem}
        </p>
      ) : null}

      {result.account ? <ReportForm accountNumber={result.account.accountNumber} bankName={result.account.bankName} /> : null}
    </section>
  );
}

function ReportForm({ accountNumber, bankName }: { accountNumber: string; bankName: string | null }) {
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState("");
  const [vendor, setVendor] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <p className="note" style={{ marginTop: 32 }}>
        Were you already scammed by this account?{" "}
        <button type="button" className="btn-text" onClick={() => setOpen(true)}>
          Report it
        </button>
      </p>
    );
  }
  if (state === "done") {
    return <p className="note" style={{ marginTop: 32 }}>Thank you. Your report will warn the next person who checks this account.</p>;
  }
  return (
    <form
      className="shield-report"
      onSubmit={(e) => {
        e.preventDefault();
        setState("busy");
        setError(null);
        void fetch("/api/shield/report", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accountNumber, bankName: bankName ?? "", vendorName: vendor, what, amountLostNaira: amount ? Number(amount.replace(/\D/g, "")) : null }),
        })
          .then(async (res) => {
            if (!res.ok) throw new Error((await res.json())?.error?.message ?? "The report wasn't saved. Try again.");
            setState("done");
          })
          .catch((err: unknown) => {
            setError(err instanceof Error ? err.message : "The report wasn't saved. Try again.");
            setState("idle");
          });
      }}
    >
      <h2 className="shield-h2">Report account {accountNumber}</h2>
      <div className="field">
        <label htmlFor="r-what">What happened?</label>
        <textarea id="r-what" className="input shield-textarea" style={{ minHeight: 110 }} required minLength={10} maxLength={600} value={what} onChange={(e) => setWhat(e.target.value)} />
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="r-vendor">Name they used (optional)</label>
          <input id="r-vendor" className="input" maxLength={120} value={vendor} onChange={(e) => setVendor(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="r-amt">Amount lost in naira (optional)</label>
          <input id="r-amt" className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
      </div>
      {error ? <p role="alert" className="shield-error">{error}</p> : null}
      <button type="submit" className="btn btn-sm" disabled={state === "busy"}>
        {state === "busy" ? "Sending…" : "Send report"}
      </button>
      <p className="note" style={{ fontSize: 14 }}>Reports are reviewed before an account is marked as confirmed. False reports are removed.</p>
    </form>
  );
}
