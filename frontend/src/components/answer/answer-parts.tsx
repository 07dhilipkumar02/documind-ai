"use client";

import { FileText, Loader2 } from "lucide-react";
import { unitLabel } from "@/components/documents/doc-meta";
import type { AskStage, Source } from "@/lib/ask";
import { cn } from "@/lib/utils";

const STAGE_LABEL: Record<AskStage, string> = {
  rewriting: "Understanding your question…",
  retrieving: "Searching your documents…",
  generating: "Writing the answer…",
};

export function AnswerStatus({ stage, sourceCount }: { stage: AskStage | null; sourceCount: number }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted">
      <Loader2 className="size-4 animate-spin text-blue-400" />
      {stage ? STAGE_LABEL[stage] : "Starting…"}
      {stage === "generating" && sourceCount > 0 && ` (${sourceCount} passage${sourceCount > 1 ? "s" : ""} found)`}
    </p>
  );
}

const shortName = (name: string) => name.replace(/\.[^.]+$/, "");

export function sourceLabel(s: Source) {
  return `${shortName(s.documentName)}${s.pageNumber != null ? `, ${unitLabel(s.pageUnit)} ${s.pageNumber}` : ""}`;
}

interface SourceChipsProps {
  citations: Source[];
  activeChunkId?: string | null;
  onSelect?: (s: Source) => void;
  className?: string;
}

/** The sources an answer cited, as buttons that open the passage in the viewer. */
export function SourceChips({ citations, activeChunkId, onSelect, className }: SourceChipsProps) {
  if (!citations.length) return null;
  const multiDoc = new Set(citations.map((c) => c.documentId)).size > 1;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {citations.map((c) => (
        <button
          key={c.chunkId}
          data-source-chip
          onClick={() => onSelect?.(c)}
          className={cn(
            "inline-flex max-w-full items-center gap-2 rounded-lg bg-white/10 px-2.5 py-1 text-xs hover:bg-white/15",
            activeChunkId === c.chunkId && "bg-blue-500/30 ring-1 ring-blue-400/60"
          )}
          title={sourceLabel(c)}
        >
          <span className="rounded bg-white/15 px-1 text-[10px] font-semibold">{c.index}</span>
          <FileText className="size-3.5 shrink-0" />
          <span className="truncate">
            {multiDoc || c.pageNumber == null ? `${shortName(c.documentName)}${c.pageNumber != null ? ", " : ""}` : ""}
            {c.pageNumber != null && (
              <span className="capitalize">
                {unitLabel(c.pageUnit)} {c.pageNumber}
              </span>
            )}
          </span>
        </button>
      ))}
    </div>
  );
}
