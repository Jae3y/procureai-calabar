"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Confirm or reject one scam report. */
export function ReviewReport({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function decide(status: "CONFIRMED" | "REJECTED") {
    setBusy(true);
    await fetch(`/api/admin/shield/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    setBusy(false);
    router.refresh();
  }
  return (
    <span style={{ display: "inline-flex", gap: 8 }}>
      <button type="button" className="btn-2" disabled={busy} onClick={() => void decide("CONFIRMED")}>Confirm</button>
      <button type="button" className="btn-text" disabled={busy} onClick={() => void decide("REJECTED")}>Reject</button>
    </span>
  );
}
