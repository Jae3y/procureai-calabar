import { z } from "zod";
import { route } from "@/lib/http/route";
import { requireAdmin } from "@/lib/http/session";
import { reviewReport } from "@/lib/shield/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ status: z.enum(["CONFIRMED", "REJECTED"]), note: z.string().max(300).default("") });

/** POST /api/admin/shield/:id: the owner confirms or rejects a scam report after looking at it. */
export const POST = route<z.output<typeof Body>, { id: string }>({ name: "admin.shield", input: Body }, async ({ input, params, req }) => {
  requireAdmin(req);
  await reviewReport(params.id, input.status, input.note);
  return { body: { ok: true } };
});
