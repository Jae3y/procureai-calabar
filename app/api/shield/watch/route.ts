import { route } from "@/lib/http/route";
import { recentWatch } from "@/lib/shield/watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/shield/watch: the public Scam watch numbers. Counts and masked values only, never a full account number. */
export const GET = route(
  { name: "shield.watch", limits: ({ ip }) => [{ key: `shield-watch:${ip}`, limit: 60, windowSeconds: 600 }] },
  async () => ({ body: await recentWatch() }),
);
