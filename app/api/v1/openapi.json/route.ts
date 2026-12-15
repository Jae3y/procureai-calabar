import { CORS_HEADERS, preflight } from "@/lib/shield/api/http";
import { buildOpenApi } from "@/lib/shield/api/openapi";

export const dynamic = "force-dynamic";

/** GET /api/v1/openapi.json: the OpenAPI 3.1 description of the public API. */
export async function GET(req: Request): Promise<Response> {
  return new Response(JSON.stringify(buildOpenApi(new URL(req.url).origin), null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300", ...CORS_HEADERS },
  });
}

export async function OPTIONS(req: Request): Promise<Response> {
  return preflight(req);
}
