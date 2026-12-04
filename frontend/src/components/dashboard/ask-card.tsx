"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AnswerText } from "@/components/answer/answer-text";
import { AnswerStatus, SourceChips, sourceLabel } from "@/components/answer/answer-parts";
import { Composer } from "@/components/chat/composer";
import { useChatSession } from "@/hooks/use-chat-session";
import { useCitation } from "./citation-context";
import { useRefreshStats } from "./stats-overview";

const SUGGESTIONS = ["Summarize the key points", "What are the main deadlines?", "What numbers are mentioned?"];

/** Quick question from the dashboard. Each question starts a saved chat that can be continued on /chat. */
export function AskCard() {
  const session = useChatSession();
  const { selected, select } = useCitation();
  const refreshStats = useRefreshStats();

  const question = session.messages.findLast((m) => m.role === "user");
  const answer = session.pending ? null : session.messages.findLast((m) => m.role === "assistant");

  // When an answer is saved, show its first citation in the Document Viewer and update the stats
  const shownAnswer = useRef<string | null>(null);
  useEffect(() => {
    if (!answer || answer.id.startsWith("local-") || shownAnswer.current === answer.id) return;
    shownAnswer.current = answer.id;
    if (answer.citations.length) select(answer.citations[0]);
    refreshStats();
  }, [answer, select, refreshStats]);

  function ask(text: string) {
    select(null);
    session.reset();
    session.send(text);
  }

  const idle = !question && !session.pending && !session.error;

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>Ask About Your Documents</CardTitle>
        <Link
          href={session.chat ? `/chat/${session.chat.id}` : "/chat"}
          className="flex items-center gap-1 text-sm text-blue-400 hover:underline"
        >
          {session.chat ? "Continue in chat" : "Open chat"} <ArrowRight className="size-3.5" />
        </Link>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <Composer onSend={ask} onStop={session.stop} streaming={session.streaming} />

        {idle && (
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => ask(s)}
                className="rounded-lg bg-white/5 px-2.5 py-1 text-xs text-muted hover:bg-white/10 hover:text-foreground"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {!idle && (
          <div className="flex-1 rounded-2xl border border-border bg-white/3 p-4">
            {question && (
              <p className="mb-3 line-clamp-2 text-xs text-muted" title={question.content}>
                Q: {question.content}
              </p>
            )}

            {session.pending && !session.pending.answer && (
              <AnswerStatus stage={session.pending.stage} sourceCount={session.pending.sources.length} />
            )}

            {(session.pending?.answer || answer) && (
              <div className="flex gap-3">
                <Sparkles className="mt-0.5 size-5 shrink-0 text-indigo-400" />
                <div className="min-w-0 flex-1">
                  <AnswerText
                    text={session.pending?.answer || answer!.content}
                    sources={session.pending?.sources ?? answer!.sources}
                    streaming={!!session.pending}
                    onCite={select}
                    activeChunkId={selected?.chunkId}
                  />
                  {answer?.stopped && <p className="mt-2 text-xs text-muted">Stopped.</p>}
                </div>
              </div>
            )}

            {session.error && (
              <p className="flex items-start gap-2 text-sm text-rose-400">
                <AlertCircle className="mt-0.5 size-4 shrink-0" /> {session.error}
              </p>
            )}

            {answer && answer.citations.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-border pt-3">
                <p className="text-xs text-muted">
                  Source{answer.citations.length > 1 ? "s" : ""}: {answer.citations.slice(0, 2).map(sourceLabel).join("; ")}
                  {answer.citations.length > 2 && ` +${answer.citations.length - 2} more`}
                </p>
                <SourceChips citations={answer.citations} activeChunkId={selected?.chunkId} onSelect={select} />
              </div>
            )}

            {answer && answer.latencyMs != null && (
              <p className="mt-3 text-[11px] text-muted">
                {(answer.latencyMs / 1000).toFixed(1)}s{answer.model ? ` · ${answer.model}` : ""}
                {!answer.grounded && answer.model && " · no citations: verify before relying on this"}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
