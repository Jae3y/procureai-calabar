import { z } from "zod";
import { DomainError } from "@/lib/domain/errors";
import { route } from "@/lib/http/route";
import { deleteShare } from "@/lib/shield/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ token: z.string().trim().min(10).max(80) });

/** DELETE /api/shield/share/[id]: take a shared verdict down early. Needs the token returned when the link was made. */
export const DELETE = route<z.output<typeof Body>, { id: string }>(
  { name: "shield.share.delete", input: Body, limits: ({ ip }) => [{ key: `shield-share-delete:${ip}`, limit: 20, windowSeconds: 3_600 }] },
  async ({ input, params }) => {
    if (!(await deleteShare(params.id, input.token))) throw new DomainError("not_found", "That link is already gone, or the key is wrong.", 404);
    return { body: { ok: true } };
  },
);
