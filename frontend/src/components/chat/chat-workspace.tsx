"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Check, FileUp, History, Loader2, MessageSquareText, Pencil, Sparkles, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SourceViewer } from "@/components/viewer/source-viewer";
import { useAsync } from "@/hooks/use-async";
import { useChatSession } from "@/hooks/use-chat-session";
import { documentsApi } from "@/lib/api";
import { chatsApi } from "@/lib/chat-api";
import { ExportMenu } from "@/components/ui/export-menu";
import type { Source } from "@/lib/ask";
import { ChatList } from "./chat-list";
import { Composer } from "./composer";
import { MessageThread } from "./message-thread";
import { ScopePicker } from "./scope-picker";

const SUGGESTIONS = [
  "Summarize the key points",
  "What are the main deadlines or dates?",
  "List the important numbers and what they refer to",
  "What risks or open issues are mentioned?",
];

function TitleEditor({ title, onSave, disabled }: { title: string; onSave: (t: string) => Promise<void>; disabled?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  if (!editing)
    return (
      <div className="flex min-w-0 items-center gap-2">
        <h1 className="truncate text-base font-semibold" title={title}>
          {title}
        </h1>
        {!disabled && (
          <button
            onClick={() => {
              setValue(title);
              setEditing(true);
            }}
            className="shrink-0 text-muted hover:text-foreground"
            aria-label="Rename chat"
            title="Rename"
          >
            <Pencil className="size-3.5" />
          </button>
        )}
      </div>
    );
  const save = async () => {
    if (value.trim() && value.trim() !== title) await onSave(value).catch(() => {});
    setEditing(false);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="flex min-w-0 flex-1 items-center gap-1"
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={120}
        autoFocus
        onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
        className="min-w-0 flex-1 rounded-lg bg-white/10 px-2 py-1 text-sm outline-none"
      />
      <button type="submit" aria-label="Save title" className="p-1 text-muted hover:text-foreground">
        <Check className="size-4" />
      </button>
      <button type="button" onClick={() => setEditing(false)} aria-label="Cancel" className="p-1 text-muted hover:text-foreground">
        <X className="size-4" />
      </button>
    </form>
  );
}

/**
 * The /chat screen. Lives in the chat layout so a streaming answer survives the URL change from
 * /chat to /chat/[id] when a new conversation is saved.
 */
export function ChatWorkspace() {
  const params = useParams<{ id?: string }>();
  const routeId = params.id;
  const docParam = useSearchParams().get("doc");
  const router = useRouter();
  const [listVersion, setListVersion] = useState(0);
  const refreshList = useCallback(() => setListVersion((v) => v + 1), []);
  const [source, setSource] = useState<Source | null>(null);

  const session = useChatSession({
    onCreated: (chat) => {
      router.replace(`/chat/${chat.id}`, { scroll: false });
      refreshList();
    },
    onChanged: refreshList,
  });
  const { load, reset, currentChatId } = session;

  // Follow the URL: open the chat in it, or start a new one (optionally scoped via ?doc=)
  useEffect(() => {
    setSource(null);
    if (routeId) {
      if (currentChatId() !== routeId) void load(routeId);
    } else {
      reset(docParam ? [docParam] : []);
    }
  }, [routeId, docParam, load, reset, currentChatId]);

  const { data: readyDocs } = useAsync(() => documentsApi.list({ status: "READY", pageSize: 1 }), []);
  const noDocuments = readyDocs?.total === 0;
  const isEmpty = !session.loading && !session.messages.length && !session.pending;

  return (
    <div className="flex h-[calc(100dvh-7.5rem)] gap-4 lg:h-[calc(100dvh-4rem)]">
      <Card className="hidden w-64 shrink-0 p-3 md:flex">
        <ChatList
          className="flex-1"
          activeId={session.chat?.id}
          version={listVersion}
          onNew={() => router.push("/chat")}
          onDeleted={(id) => id === currentChatId() && router.push("/chat")}
        />
      </Card>

      <Card className="flex min-w-0 flex-1 flex-col">
        {/* Wraps the controls onto a second row when narrow (e.g. source viewer open) so the title stays readable */}
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-3 sm:px-5">
          <MessageSquareText className="size-5 shrink-0 text-blue-400" />
          <div className="min-w-40 flex-1">
            {session.chat ? (
              <TitleEditor key={session.chat.id} title={session.chat.title} onSave={session.rename} disabled={session.streaming} />
            ) : (
              <h1 className="text-base font-semibold">{session.loading ? "Loading…" : "New chat"}</h1>
            )}
          </div>
          {session.chat && session.messages.length > 0 && (
            <ExportMenu
              urlFor={(f) => chatsApi.exportUrl(session.chat!.id, f)}
              printable={false}
              disabled={session.streaming}
              className="hidden sm:block"
            />
          )}
          <ScopePicker value={session.scope} onChange={session.setScope} disabled={session.loading || session.streaming} />
          <Link href="/history" className="text-muted hover:text-foreground md:hidden" aria-label="Chat history">
            <History className="size-5" />
          </Link>
        </header>

        {session.loading && <Loader2 className="mx-auto mt-16 size-6 animate-spin text-muted" />}

        {session.loadError && (
          <div className="m-auto max-w-sm p-6 text-center">
            <p className="text-sm text-rose-400">{session.loadError}</p>
            <Button variant="outline" className="mt-4" onClick={() => router.push("/chat")}>
              Start a new chat
            </Button>
          </div>
        )}

        {isEmpty && !session.loadError && (
          <div className="m-auto max-w-xl px-6 py-10 text-center">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-indigo-500/20">
              <Sparkles className="size-7 text-indigo-300" />
            </div>
            <h2 className="mt-4 text-xl font-semibold">Chat with your documents</h2>
            {noDocuments ? (
              <>
                <p className="mt-2 text-sm text-muted">Upload a document first. Once it&apos;s processed, ask anything about it here.</p>
                <Button asChild className="mt-5">
                  <Link href="/documents">
                    <FileUp /> Upload documents
                  </Link>
                </Button>
              </>
            ) : (
              <>
                <p className="mt-2 text-sm text-muted">
                  Answers come only from your documents, with numbered citations you can click to see the exact page.
                  {session.scope.length > 0 &&
                    ` This chat searches ${session.scope.length} selected document${session.scope.length > 1 ? "s" : ""}.`}
                </p>
                <div className="mt-6 grid gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => session.send(s)}
                      className="rounded-xl border border-border bg-white/3 px-3 py-2.5 text-left text-sm text-muted hover:bg-white/8 hover:text-foreground"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {!isEmpty && !session.loading && (
          <MessageThread
            messages={session.messages}
            pending={session.pending}
            error={session.error}
            activeChunkId={source?.chunkId}
            onCite={setSource}
            onFeedback={session.setFeedback}
            onRegenerate={session.regenerate}
            onRetry={session.retry}
          />
        )}

        <div className="px-4 pb-4 sm:px-5">
          <div className="mx-auto max-w-3xl">
            <Composer
              key={routeId ?? "new"}
              onSend={session.send}
              onStop={session.stop}
              streaming={session.streaming}
              disabled={session.loading || !!session.loadError || noDocuments}
              autoFocus
            />
            <p className="mt-1.5 text-center text-[11px] text-muted">
              AI answers can be wrong. Check the cited sources for anything important.
            </p>
          </div>
        </div>
      </Card>

      {source && (
        <>
          {/* Side panel on wide screens, overlay below that */}
          <div className="fixed inset-0 z-40 bg-black/50 xl:hidden" onClick={() => setSource(null)} />
          <Card className="fixed inset-y-4 right-4 z-50 flex w-[min(560px,calc(100vw-2rem))] flex-col p-4 xl:static xl:z-auto xl:w-[440px] xl:shrink-0 2xl:w-[520px]">
            <SourceViewer source={source} onClose={() => setSource(null)} className="flex-1" />
          </Card>
        </>
      )}
    </div>
  );
}
