import { handleCheck } from "@/lib/shield/api/handler";
import { apiError, preflight, requestIdFor } from "@/lib/shield/api/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** The same room the web check has: AI reading can be slow on free tiers. */
export const maxDuration = 60;

/** POST /api/v1/shield/check: the public Shield API. See /shield/api for the documentation. */
export async function POST(req: Request): Promise<Response> {
  return handleCheck(req);
}

export async function OPTIONS(req: Request): Promise<Response> {
  return preflight(req);
}

/** Anything else gets the same JSON error shape instead of an empty 405. */
export async function GET(req: Request): Promise<Response> {
  return apiError(405, "method_not_allowed", "Use POST. See /shield/api for the documentation.", requestIdFor(req), { headers: { Allow: "POST, OPTIONS" } });
}
