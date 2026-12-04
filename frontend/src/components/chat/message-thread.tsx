"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy, RotateCcw, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { AnswerText } from "@/components/answer/answer-text";
import { AnswerStatus, SourceChips } from "@/components/answer/answer-parts";
import type { Source } from "@/lib/ask";
import type { ChatMessage, Feedback } from "@/lib/chat-api";
import type { PendingAnswer } from "@/hooks/use-chat-session";
import { cn } from "@/lib/utils";

interface ThreadProps {
  messages: ChatMessage[];
  pending: PendingAnswer | null;
  error: string | null;
  activeChunkId?: string | null;
  onCite: (s: Source) => void;
  onFeedback: (id: string, fb: Feedback | null) => void;
  onRegenerate: () => void;
  onRetry: () => void;
}

function IconButton({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn("rounded-md p-1.5 text-muted hover:bg-white/10 hover:text-foreground", active && "text-blue-300")}
    >
      {children}
    </button>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      label={copied ? "Copied" : "Copy answer"}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </IconButton>
  );
}

function AssistantAvatar() {
  return (
    <div className="grid size-8 shrink-0 place-items-center rounded-full bg-indigo-500/20">
      <Sparkles className="size-4 text-indigo-300" />
    </div>
  );
}

/** The conversation, with streaming answer, citations and per-answer actions. Sticks to the bottom while streaming. */
export function MessageThread({ messages, pending, error, activeChunkId, onCite, onFeedback, onRegenerate, onRetry }: ThreadProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [messages, pending, error]);

  const lastAssistant = messages.findLast((m) => m.role === "assistant");

  return (
    <div
      ref={scrollRef}
      onScroll={(e) => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
      className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-white">
              {m.content}
            </div>
          ) : (
            <div key={m.id} className="flex gap-3">
              <AssistantAvatar />
              <div className="min-w-0 flex-1">
                <AnswerText text={m.content} sources={m.sources} onCite={onCite} activeChunkId={activeChunkId} />
                {m.stopped && (
                  <p className="mt-2 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-300">
                    Stopped before finishing
                  </p>
                )}
                <SourceChips citations={m.citations} activeChunkId={activeChunkId} onSelect={onCite} className="mt-3" />

                <div className="mt-2 flex flex-wrap items-center gap-0.5">
                  <CopyButton text={m.content} />
                  {!m.id.startsWith("local-") && !m.stopped && (
                    <>
                      <IconButton
                        label="Helpful"
                        active={m.feedback === "UP"}
                        onClick={() => onFeedback(m.id, m.feedback === "UP" ? null : "UP")}
                      >
                        <ThumbsUp className={cn("size-3.5", m.feedback === "UP" && "fill-current")} />
                      </IconButton>
                      <IconButton
                        label="Not helpful"
                        active={m.feedback === "DOWN"}
                        onClick={() => onFeedback(m.id, m.feedback === "DOWN" ? null : "DOWN")}
                      >
                        <ThumbsDown className={cn("size-3.5", m.feedback === "DOWN" && "fill-current")} />
                      </IconButton>
                    </>
                  )}
                  {m === lastAssistant && !pending && (
                    <IconButton label="Regenerate answer" onClick={onRegenerate}>
                      <RotateCcw className="size-3.5" />
                    </IconButton>
                  )}
                  <span className="ml-2 text-[11px] text-muted">
                    {m.latencyMs != null && `${(m.latencyMs / 1000).toFixed(1)}s`}
                    {m.model && ` · ${m.model}`}
                    {m.model && m.grounded === false && " · no citations: verify before relying on this"}
                  </span>
                </div>
              </div>
            </div>
          )
        )}

        {pending && (
          <div className="flex gap-3">
            <AssistantAvatar />
            <div className="min-w-0 flex-1 pt-1">
              {pending.answer ? (
                <AnswerText text={pending.answer} sources={pending.sources} streaming onCite={onCite} activeChunkId={activeChunkId} />
              ) : (
                <AnswerStatus stage={pending.stage} sourceCount={pending.sources.length} />
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <p className="flex-1">{error}</p>
            <button onClick={onRetry} className="shrink-0 font-medium text-rose-200 underline-offset-2 hover:underline">
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
