import { z } from "zod";
import { route } from "@/lib/http/route";
import { createShare } from "@/lib/shield/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ checkId: z.string().trim().min(10).max(40) });

/**
 * POST /api/shield/share: make the public link for a check. The link carries a redacted copy built on the server from
 * the saved check, so the caller can't put their own words on a page under our name. Rate-limited per network address.
 */
export const POST = route<z.output<typeof Body>>(
  {
    name: "shield.share",
    input: Body,
    limits: ({ ip }) => [
      { key: `shield-share:${ip}`, limit: 10, windowSeconds: 3_600 },
      { key: `shield-share-day:${ip}`, limit: 40, windowSeconds: 86_400 },
    ],
  },
  async ({ input }) => {
    const s = await createShare(input.checkId);
    return { status: s.deleteToken ? 201 : 200, body: { id: s.id, path: s.path, expiresAt: s.expiresAt.toISOString(), deleteToken: s.deleteToken } };
  },
);
