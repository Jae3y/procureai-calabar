import { route } from "@/lib/http/route";
import { checkVendor } from "@/lib/shield/check";
import { CheckBody, toShieldInput, type CheckBodyT } from "@/lib/shield/input";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Screenshot reading and voice-note transcription can take a while on free AI tiers. */
export const maxDuration = 60;

/**
 * POST /api/shield/check: check a vendor before paying. Open to everyone, no account needed. Rate-limited per network
 * address because each check can use AI and a bank lookup.
 */
export const POST = route<CheckBodyT>(
  {
    name: "shield.check",
    input: CheckBody,
    limits: ({ ip }) => [
      { key: `shield:${ip}`, limit: 12, windowSeconds: 600 },
      { key: `shield-day:${ip}`, limit: 60, windowSeconds: 86_400 },
    ],
  },
  async ({ input }) => {
    const result = await checkVendor(toShieldInput(input), "web");
    return { body: result };
  },
);
