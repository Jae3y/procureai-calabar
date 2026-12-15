import { z } from "zod";
import { reporterKeyForIp } from "@/lib/crypto";
import { route } from "@/lib/http/route";
import { reportScamAccount } from "@/lib/shield/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  accountNumber: z.string().trim().max(20),
  bankName: z.string().trim().max(80).default(""),
  vendorName: z.string().trim().max(120).default(""),
  what: z.string().trim().max(600),
  amountLostNaira: z.coerce.number().int().min(0).max(1_000_000_000).nullish(),
});

/** POST /api/shield/report: report an account that scammed you. One report per person per account. */
export const POST = route<z.output<typeof Body>>(
  { name: "shield.report", input: Body, maxBodyBytes: 8_000, limits: ({ ip }) => [{ key: `shield-report:${ip}`, limit: 5, windowSeconds: 3_600 }] },
  async ({ input, ip }) => {
    const r = await reportScamAccount({ ...input, channel: "web", reporterKey: reporterKeyForIp(ip) });
    return { status: r.created ? 201 : 200, body: { ok: true, updated: !r.created } };
  },
);
