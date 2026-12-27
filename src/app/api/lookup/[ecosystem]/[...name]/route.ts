import { lookupPackage } from "@/lib/registry/lookup";
import { ecosystemSchema, isValidPackageName, type Ecosystem } from "@/lib/registry/types";

function json(body: unknown, status: number, cacheControl: string): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": cacheControl },
  });
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * GET /api/lookup/[ecosystem]/[...name]
 * Looks up one package. Scoped npm names arrive as two path segments.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ ecosystem: string; name: string[] }> },
): Promise<Response> {
  const params = await context.params;
  const ecosystemParsed = ecosystemSchema.safeParse(params.ecosystem);
  if (!ecosystemParsed.success) {
    return json({ error: "Unknown ecosystem. Use npm or pypi." }, 400, "no-store");
  }
  const ecosystem: Ecosystem = ecosystemParsed.data;
  const segments = params.name ?? [];
  if (segments.length === 0 || segments.length > 2) {
    return json({ error: "Provide a package name." }, 400, "no-store");
  }
  const decoded: string[] = [];
  for (const segment of segments) {
    const value = decodeSegment(segment);
    if (value === null) return json({ error: "Package name is not valid URL encoding." }, 400, "no-store");
    decoded.push(value);
  }
  const name = decoded.join("/").trim();
  if (!isValidPackageName(ecosystem, name)) {
    return json({ error: "Not a valid package name for this ecosystem." }, 400, "no-store");
  }

  const metadata = await lookupPackage(ecosystem, name);
  if (metadata.status === "error") {
    const status = metadata.error?.code === "invalid-name" ? 400 : 502;
    return json(metadata, status, "no-store");
  }
  return json(metadata, 200, "public, max-age=300");
}
