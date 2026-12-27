import type { RegistryErrorCode } from "./types";

export const USER_AGENT = "PkgGuard/0.1 (+https://github.com/AbdulShajeed/pkgguard)";
export const DEFAULT_TIMEOUT_MS = 8_000;
/** Maximum response body accepted from a registry, in bytes (2 MiB). */
export const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
export const DEFAULT_RETRY_DELAY_MS = 200;
/** Longest Retry-After delay honored before the single retry, in milliseconds. */
export const MAX_RETRY_DELAY_MS = 1_000;

const ALLOWED_HOSTS = new Set(["registry.npmjs.org", "pypi.org"]);

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  /** Sleep function, injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
}

export type SafeFetchSuccess = {
  ok: true;
  status: number;
  body: string;
  headers: Headers;
};

export type SafeFetchFailure = {
  ok: false;
  status: number | null;
  code: RegistryErrorCode;
  message: string;
};

export type SafeFetchResult = SafeFetchSuccess | SafeFetchFailure;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Only https URLs on the public npm and PyPI registry hosts are fetched. */
export function isAllowedRegistryUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  return ALLOWED_HOSTS.has(parsed.hostname);
}

function retryDelay(response: Response, fallback: number): number {
  const header = response.headers.get("retry-after");
  if (!header) return Math.min(fallback, MAX_RETRY_DELAY_MS);
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS);
  }
  const date = Date.parse(header);
  if (!Number.isNaN(date)) {
    return Math.min(Math.max(0, date - Date.now()), MAX_RETRY_DELAY_MS);
  }
  return Math.min(fallback, MAX_RETRY_DELAY_MS);
}

function isRetryable(status: number): boolean {
  return status === 429 || status >= 500;
}

class BodyTooLargeError extends Error {}

async function readCapped(response: Response, maxBytes: number): Promise<string> {
  const declared = response.headers.get("content-length");
  if (declared && Number(declared) > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new BodyTooLargeError();
  }
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw new BodyTooLargeError();
    return text;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new BodyTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(out);
}

function failure(status: number | null, code: RegistryErrorCode, message: string): SafeFetchFailure {
  return { ok: false, status, code, message };
}

async function requestOnce(
  url: string,
  options: Required<Pick<SafeFetchOptions, "timeoutMs" | "maxBytes">> & {
    fetchImpl: typeof fetch;
    signal?: AbortSignal;
  },
): Promise<SafeFetchResult | { retry: Response }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const response = await options.fetchImpl(url, {
      method: "GET",
      redirect: "error",
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      signal: controller.signal,
    });
    if (isRetryable(response.status)) {
      await response.body?.cancel().catch(() => undefined);
      return { retry: response };
    }
    try {
      const body = await readCapped(response, options.maxBytes);
      return { ok: true, status: response.status, body, headers: response.headers };
    } catch (error) {
      if (error instanceof BodyTooLargeError) {
        return failure(response.status, "too-large", "Registry response exceeded the size limit.");
      }
      if (controller.signal.aborted) {
        return failure(null, "timeout", "Registry request timed out.");
      }
      return failure(response.status, "network", "Could not read the registry response.");
    }
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
      return failure(null, "timeout", "Registry request timed out.");
    }
    return failure(null, "network", "Could not reach the registry.");
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

function statusFailure(status: number): SafeFetchFailure {
  if (status === 429) return failure(status, "rate-limited", "The registry rate-limited this request.");
  return failure(status, "upstream", `The registry returned HTTP ${status}.`);
}

/**
 * Read-only GET of a public registry URL.
 * Enforces https and an allowlist of registry hosts, a timeout, a streamed byte cap,
 * and an explicit User-Agent. Retries once on HTTP 429 or 5xx.
 */
export async function safeFetch(url: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  if (!isAllowedRegistryUrl(url)) {
    return failure(null, "network", "Only https URLs on the public npm and PyPI registries can be fetched.");
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  const first = await requestOnce(url, { timeoutMs, maxBytes, fetchImpl, signal: options.signal });
  if (!("retry" in first)) return first;

  await sleep(retryDelay(first.retry, retryDelayMs));
  const second = await requestOnce(url, { timeoutMs, maxBytes, fetchImpl, signal: options.signal });
  if (!("retry" in second)) return second;
  return statusFailure(second.retry.status);
}
