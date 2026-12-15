"use client";

import { useState } from "react";

/** Calls the real public API from the docs page and shows the raw answer. */
export function ApiTryIt({ example }: { example: object }) {
  const [body, setBody] = useState(() => JSON.stringify(example, null, 2));
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ status: string; text: string } | null>(null);

  async function send() {
    setBusy(true);
    setAnswer(null);
    const started = performance.now();
    try {
      const res = await fetch("/api/v1/shield/check", { method: "POST", headers: { "Content-Type": "application/json" }, body });
      const text = JSON.stringify(await res.json(), null, 2);
      const left = res.headers.get("RateLimit-Remaining");
      setAnswer({ status: `HTTP ${res.status} in ${((performance.now() - started) / 1000).toFixed(1)} s${left ? ` · ${left} checks left in this window` : ""}`, text });
    } catch {
      setAnswer({ status: "No answer", text: "The API could not be reached. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shield-form">
      <div className="field">
        <label htmlFor="api-body">Request body (JSON)</label>
        <textarea id="api-body" className="input shield-textarea mono" style={{ fontSize: 14 }} spellCheck={false} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      <button type="button" className="btn btn-sm" style={{ justifySelf: "start" }} disabled={busy} onClick={() => void send()}>
        {busy ? "Sending…" : "Send request"}
      </button>
      <div aria-live="polite">
        {answer ? (
          <>
            <p className="note" style={{ margin: "0 0 8px" }}>{answer.status}</p>
            <pre className="shield-read" style={{ maxHeight: 420, overflow: "auto", margin: 0 }} tabIndex={0}>{answer.text}</pre>
          </>
        ) : null}
      </div>
    </div>
  );
}
