import { z } from "zod";
import { lookupPackages, MAX_BATCH_SIZE } from "@/lib/registry/lookup";
import { lookupRequestSchema } from "@/lib/registry/types";

const batchLookupSchema = z.object({
  packages: z.array(lookupRequestSchema).min(1).max(MAX_BATCH_SIZE),
});

function json(body: unknown, status: number, cacheControl: string): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": cacheControl },
  });
}

/**
 * POST /api/lookup
 * Body: { "packages": [{ "ecosystem": "npm" | "pypi", "name": "..." }] }
 * Looks up at most 50 packages. One failed lookup does not fail the batch.
 */
export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Request body must be JSON." }, 400, "no-store");
  }

  if (
    payload &&
    typeof payload === "object" &&
    Array.isArray((payload as { packages?: unknown }).packages) &&
    (payload as { packages: unknown[] }).packages.length > MAX_BATCH_SIZE
  ) {
    return json({ error: "A batch can contain at most " + MAX_BATCH_SIZE + " packages." }, 400, "no-store");
  }

  const parsed = batchLookupSchema.safeParse(payload);
  if (!parsed.success) {
    return json(
      { error: "Expected { packages: [{ ecosystem, name }] } with 1 to " + MAX_BATCH_SIZE + " packages." },
      400,
      "no-store",
    );
  }

  const result = await lookupPackages(parsed.data.packages);
  return json(result, 200, "no-store");
}
