import { z } from "zod";
import { parseInput } from "@/lib/parse";
import { analyzeInput } from "@/lib/risk/analyze";
import { MAX_BATCH_SIZE } from "@/lib/registry/lookup";

/** Maximum characters accepted in the pasted `input` field. */
export const MAX_ANALYZE_INPUT_CHARS = 20_000;
/** Maximum request body size in bytes, checked before JSON parsing. */
export const MAX_ANALYZE_BODY_BYTES = 64 * 1024;

export const analyzeRequestSchema = z.object({
  input: z
    .string({ error: "Expected { \"input\": string }." })
    .max(MAX_ANALYZE_INPUT_CHARS, {
      error: `Input is too long. Paste at most ${MAX_ANALYZE_INPUT_CHARS.toLocaleString("en-US")} characters.`,
    })
    .refine((value) => value.trim().length > 0, {
      error: "Paste an install command, a package.json, or a requirements.txt.",
    }),
});
export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * POST /api/analyze
 * Body: { "input": "<install command, package.json, or requirements.txt>" }
 * Parses the pasted text, looks up each package name on npm or PyPI, runs the risk
 * checks, and returns the analyze result. Only package names are sent to registries.
 */
export async function POST(request: Request): Promise<Response> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_ANALYZE_BODY_BYTES) {
    return json({ error: `Request body is too large. Send at most ${MAX_ANALYZE_BODY_BYTES / 1024} KiB.` }, 413);
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return json({ error: "Could not read the request body." }, 400);
  }
  if (new TextEncoder().encode(raw).byteLength > MAX_ANALYZE_BODY_BYTES) {
    return json({ error: `Request body is too large. Send at most ${MAX_ANALYZE_BODY_BYTES / 1024} KiB.` }, 413);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ error: "Request body must be JSON." }, 400);
  }

  const parsed = analyzeRequestSchema.safeParse(payload);
  if (!parsed.success) {
    const tooLong =
      payload !== null &&
      typeof payload === "object" &&
      typeof (payload as { input?: unknown }).input === "string" &&
      ((payload as { input: string }).input.length > MAX_ANALYZE_INPUT_CHARS);
    const message = parsed.error.issues[0]?.message ?? "Expected { \"input\": string }.";
    return json({ error: message }, tooLong ? 413 : 400);
  }

  const input = parsed.data.input;
  const packageCount = parseInput(input).packages.length;
  if (packageCount > MAX_BATCH_SIZE) {
    return json(
      { error: `Too many packages: ${packageCount}. Check at most ${MAX_BATCH_SIZE} packages at a time.` },
      400,
    );
  }

  try {
    const result = await analyzeInput(input);
    return json(result, 200);
  } catch {
    return json({ error: "The check could not be completed. Try again in a moment." }, 500);
  }
}
