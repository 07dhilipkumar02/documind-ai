import type { PageUnit } from "./api";
import { postEventStream } from "./sse";

export interface Source {
  index: number;
  chunkId: string;
  documentId: string;
  documentName: string;
  pageUnit: PageUnit;
  pageNumber: number | null;
  similarity: number | null;
  snippet: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AskInput {
  question: string;
  documentIds?: string[];
  history?: ChatTurn[];
}

export type AskStage = "rewriting" | "retrieving" | "generating";

export interface DoneEvent {
  answer: string;
  citations: Source[];
  grounded: boolean;
  model: string | null;
  latencyMs: number;
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface AskHandlers {
  onStage?: (stage: AskStage) => void;
  onSources?: (sources: Source[], searchQuery: string) => void;
  onModel?: (model: string) => void;
  onDelta?: (text: string) => void;
  onDone?: (done: DoneEvent) => void;
}

/** Routes the RAG pipeline's events to handlers (shared by stateless ask and chat). */
export function dispatchRagEvent(event: string, data: unknown, h: AskHandlers) {
  const d = data as Record<string, never>;
  switch (event) {
    case "status":
      h.onStage?.(d.stage);
      break;
    case "sources":
      h.onSources?.(d.sources, d.searchQuery);
      break;
    case "model":
      h.onModel?.(d.model);
      break;
    case "delta":
      h.onDelta?.(d.text);
      break;
    case "done":
      h.onDone?.(data as DoneEvent);
      break;
  }
}

/** Stateless question (no saved history): POST /ask. */
export function streamAsk(input: AskInput, handlers: AskHandlers, signal?: AbortSignal) {
  return postEventStream("/ask", input, (event, data) => dispatchRagEvent(event, data, handlers), signal);
}
