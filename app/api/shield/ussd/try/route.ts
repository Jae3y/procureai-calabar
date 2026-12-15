import { z } from "zod";
import { reporterKeyForIp } from "@/lib/crypto";
import { rateLimit } from "@/lib/http/rate-limit";
import { route } from "@/lib/http/route";
import { checkVendor } from "@/lib/shield/check";
import { reportScamAccount } from "@/lib/shield/registry";
import { handleUssd } from "@/lib/shield/ussd-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ text: z.string().max(60).regex(/^[\d*\s-]*$/) });

/**
 * POST /api/shield/ussd/try: the phone on /shield/ussd. It runs the same handler a mobile network calls, with the visitor's
 * address in place of a phone number, so one person still counts once per reported account.
 */
export const POST = route<z.output<typeof Body>>(
  { name: "shield.ussd.try", input: Body, maxBodyBytes: 1_000, limits: ({ ip }) => [{ key: `shield-ussd-try:${ip}`, limit: 120, windowSeconds: 600 }] },
  async ({ input, ip }) => {
    const screen = await handleUssd(new URLSearchParams({ text: input.text }).toString(), ip, {
      rateLimit,
      check: (q) => checkVendor(q, "ussd"),
      report: ({ accountNumber, reporterKey }) => reportScamAccount({ accountNumber, what: "Reported as a scam account by USSD.", channel: "ussd", reporterKey }),
      reporterKey: () => reporterKeyForIp(ip),
    });
    return { body: { screen } };
  },
);
