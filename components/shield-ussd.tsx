"use client";

import { useState } from "react";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

/** A basic phone that talks to the real USSD handler. The network sends every answer so far, joined with "*", and so does this. */
export function UssdPhone() {
  const [answers, setAnswers] = useState<string[]>([]);
  const [screen, setScreen] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const open = screen?.startsWith("CON ") ?? false;

  async function send(next: string[]) {
    setBusy(true);
    try {
      const res = await fetch("/api/shield/ussd/try", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: next.join("*") }) });
      const body = await res.json();
      setScreen(res.ok ? body.screen : `END ${body?.error?.message ?? "Try again."}`);
      setAnswers(next);
    } catch {
      setScreen("END No network. Check your connection and dial again.");
    } finally {
      setTyped("");
      setBusy(false);
    }
  }

  return (
    <form
      className="ussd"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        if (!open) void send([]);
        else if (typed) void send([...answers, typed]);
      }}
    >
      <div className="ussd-screen" aria-live="polite">
        {busy ? "USSD code running…" : screen ? screen.slice(4) : "Press Dial to start"}
      </div>
      <input className="ussd-input" aria-label="Your answer" inputMode="numeric" autoComplete="off" value={typed} maxLength={14} disabled={!open || busy} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))} />
      <div className="ussd-row">
        <button type="submit" className="ussd-go" disabled={busy || (open && !typed)}>
          {open ? "Send" : screen ? "Dial again" : "Dial"}
        </button>
        <button type="button" className="ussd-end" disabled={busy || !screen} onClick={() => { setScreen(null); setAnswers([]); setTyped(""); }}>
          End
        </button>
      </div>
      <div className="ussd-keys">
        {KEYS.map((k) => (
          <button key={k} type="button" disabled={!open || busy || !/\d/.test(k)} onClick={() => setTyped((t) => (t + k).slice(0, 14))}>
            {k}
          </button>
        ))}
      </div>
    </form>
  );
}
