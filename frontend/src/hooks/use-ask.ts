"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { streamAsk, type AskInput, type AskStage, type DoneEvent, type Source } from "@/lib/ask";

export interface AskState {
  question: string;
  status: "idle" | "streaming" | "done" | "error" | "stopped";
  stage: AskStage | null;
  sources: Source[];
  answer: string;
  done: DoneEvent | null;
  error: string | null;
}

const initial: AskState = {
  question: "",
  status: "idle",
  stage: null,
  sources: [],
  answer: "",
  done: null,
  error: null,
};

/** Streams one RAG answer at a time; asking again or stopping cancels the previous request. */
export function useAsk() {
  const [state, setState] = useState<AskState>(initial);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const ask = useCallback(async (input: AskInput) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setState({ ...initial, question: input.question, status: "streaming" });

    try {
      await streamAsk(
        input,
        {
          onStage: (stage) => setState((s) => ({ ...s, stage })),
          onSources: (sources) => setState((s) => ({ ...s, sources })),
          onDelta: (text) => setState((s) => ({ ...s, answer: s.answer + text })),
          onDone: (done) => setState((s) => ({ ...s, done, answer: done.answer, status: "done", stage: null })),
        },
        ctrl.signal
      );
      // Stream ended without a "done" event (e.g. server restarted mid-answer)
      setState((s) => (s.status === "streaming" ? { ...s, status: "error", error: "The answer was interrupted." } : s));
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setState((s) => ({ ...s, status: "error", stage: null, error: err instanceof Error ? err.message : "Something went wrong" }));
    }
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setState((s) => (s.status === "streaming" ? { ...s, status: "stopped", stage: null } : s));
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setState(initial);
  }, []);

  return { ...state, ask, stop, reset };
}
