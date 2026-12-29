"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AnalyzeResult } from "@/lib/risk/analyze";

export type AnalyzeStatus = "idle" | "loading" | "success" | "error" | "cancelled";

export interface UseAnalyzeState {
  status: AnalyzeStatus;
  result: AnalyzeResult | null;
  error: string | null;
}

export interface UseAnalyze extends UseAnalyzeState {
  /** Send the text to /api/analyze. A request already in flight is aborted first. */
  analyze: (input: string) => Promise<void>;
  /** Abort the request in flight and mark the check as cancelled. */
  cancel: () => void;
  /** Clear the result and any error. */
  reset: () => void;
}

const INITIAL: UseAnalyzeState = { status: "idle", result: null, error: null };

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === "string" && body.error) return body.error;
  } catch {
    // Fall through to the generic message.
  }
  return `The check failed (HTTP ${response.status}). Try again in a moment.`;
}

function isAnalyzeResult(value: unknown): value is AnalyzeResult {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<AnalyzeResult>;
  return Array.isArray(candidate.packages) && !!candidate.summary && Array.isArray(candidate.warnings);
}

/** Client hook that posts pasted text to /api/analyze and tracks loading, error, and cancel states. */
export function useAnalyze(): UseAnalyze {
  const [state, setState] = useState<UseAnalyzeState>(INITIAL);
  const controllerRef = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controllerRef.current = null;
    controller.abort();
    setState((previous) => ({ ...previous, status: "cancelled", error: null }));
  }, []);

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState(INITIAL);
  }, []);

  const analyze = useCallback(async (input: string) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState((previous) => ({ ...previous, status: "loading", error: null }));

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input }),
        signal: controller.signal,
      });
      if (controllerRef.current !== controller) return;
      if (!response.ok) {
        const message = await readError(response);
        if (controllerRef.current !== controller) return;
        controllerRef.current = null;
        setState((previous) => ({ ...previous, status: "error", error: message }));
        return;
      }
      const body: unknown = await response.json();
      if (controllerRef.current !== controller) return;
      controllerRef.current = null;
      if (!isAnalyzeResult(body)) {
        setState((previous) => ({ ...previous, status: "error", error: "The server returned an unexpected response." }));
        return;
      }
      setState({ status: "success", result: body, error: null });
    } catch (error) {
      if (controllerRef.current !== controller) return;
      controllerRef.current = null;
      if (error instanceof DOMException && error.name === "AbortError") {
        setState((previous) => ({ ...previous, status: "cancelled", error: null }));
        return;
      }
      setState((previous) => ({
        ...previous,
        status: "error",
        error: "Could not reach the server. Check your connection and try again.",
      }));
    }
  }, []);

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);

  return { ...state, analyze, cancel, reset };
}
