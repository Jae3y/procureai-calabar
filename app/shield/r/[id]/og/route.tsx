import { ImageResponse } from "next/og";
import { env } from "@/lib/env";
import { getPublicVerdict, HEADLINES } from "@/lib/shield/share";
import type { VerdictLevel } from "@/lib/shield/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COLOUR: Record<VerdictLevel, { bg: string; fg: string; label: string }> = {
  high_risk: { bg: "#B3261E", fg: "#FFFFFF", label: "HIGH RISK" },
  caution: { bg: "#B26A00", fg: "#FFFFFF", label: "BE CAREFUL" },
  no_red_flags: { bg: "#1F7A4D", fg: "#FFFFFF", label: "NO RED FLAGS" },
  not_enough_info: { bg: "#5E5B52", fg: "#FFFFFF", label: "NOT ENOUGH INFO" },
};

/** GET /shield/r/[id]/og: the preview card for a shared verdict. Built from the redacted copy only. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  const v = await getPublicVerdict(id);
  const level: VerdictLevel = v?.level ?? "not_enough_info";
  const c = COLOUR[level];
  const concerns = v ? v.flags.filter((f) => f.level === "danger" || f.level === "warning").slice(0, 3) : [];
  const headline = v ? HEADLINES[level] : "Check a vendor before you pay";
  const image = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#F6F3EC", padding: "56px 72px", color: "#16150F" }}>
        <div style={{ display: "flex", fontSize: 32, fontWeight: 700 }}>ProcureAI Shield</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", alignSelf: "flex-start", background: c.bg, color: c.fg, fontSize: 30, fontWeight: 700, padding: "8px 22px", borderRadius: 8 }}>
            {c.label}
            {v && level !== "not_enough_info" ? ` · Risk ${v.riskScore}/100` : ""}
          </div>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>{headline}</div>
          {concerns.map((f) => (
            <div key={f.text} style={{ display: "flex", fontSize: 30, color: "#3A382F" }}>
              {`• ${f.text}`}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", fontSize: 26, color: "#1F7A4D", fontWeight: 600 }}>Check your vendor before you pay, {`free · ${new URL(env().APP_BASE_URL).host}/shield`}</div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
  // A card for a link that is gone must not be cached for long: the link may come back as a 404 page.
  image.headers.set("Cache-Control", v ? "public, max-age=3600, s-maxage=3600" : "public, max-age=60");
  return image;
}
