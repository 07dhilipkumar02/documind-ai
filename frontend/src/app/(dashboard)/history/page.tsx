"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, History, Loader2, MessageSquare, Plus, Search, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { relativeTime } from "@/components/chat/chat-list";
import { useAsync, useDebounced } from "@/hooks/use-async";
import { chatsApi } from "@/lib/chat-api";

const PAGE_SIZE = 20;

export default function HistoryPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const query = useDebounced(q.trim(), 300);
  const { data, loading, error, reload } = useAsync(
    () => chatsApi.list({ q: query || undefined, page, pageSize: PAGE_SIZE }),
    [query, page]
  );
  const [deleting, setDeleting] = useState<string | null>(null);

  async function remove(id: string, title: string) {
    if (!confirm(`Delete "${title}"? This can't be undone.`)) return;
    setDeleting(id);
    try {
      await chatsApi.remove(id);
      if (data?.items.length === 1 && page > 1) setPage(page - 1);
      else await reload(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not delete the chat");
    } finally {
      setDeleting(null);
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <History className="size-6 text-blue-400" /> Chat History
          </h1>
          <p className="mt-1 text-sm text-muted">Revisit and continue your previous conversations.</p>
        </div>
        <Button asChild>
          <Link href="/chat">
            <Plus /> New chat
          </Link>
        </Button>
      </div>

      <label className="glass flex items-center gap-2 rounded-xl px-4 py-2.5">
        <Search className="size-4 text-muted" />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Search by title or anything said in the conversation…"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
        />
        {loading && data && <Loader2 className="size-4 animate-spin text-muted" />}
      </label>

      {error && <p className="text-sm text-rose-400">{error}</p>}
      {loading && !data && <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted" />}

      {data && !data.items.length && (
        <Card className="p-10 text-center">
          <MessageSquare className="mx-auto size-10 text-muted" />
          <p className="mt-3 font-medium">{query ? "No conversations match your search" : "No conversations yet"}</p>
          {!query && (
            <p className="mt-1 text-sm text-muted">
              <Link href="/chat" className="text-blue-400 hover:underline">
                Start a chat
              </Link>{" "}
              to ask questions about your documents.
            </p>
          )}
        </Card>
      )}

      {data && data.items.length > 0 && (
        <Card className="divide-y divide-border">
          {data.items.map((c) => (
            <div key={c.id} className="group flex items-start gap-4 px-5 py-4 hover:bg-white/3">
              <div className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-blue-500/15 text-blue-300">
                <MessageSquare className="size-4" />
              </div>
              <Link href={`/chat/${c.id}`} className="min-w-0 flex-1">
                <div className="flex items-baseline gap-3">
                  <p className="truncate font-medium group-hover:text-blue-300">{c.title}</p>
                  <span className="shrink-0 text-xs text-muted">{relativeTime(c.updatedAt)}</span>
                </div>
                {c.lastMessage && <p className="mt-1 line-clamp-2 text-sm text-muted">{c.lastMessage}</p>}
                <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                  <span>
                    {c.messageCount} message{c.messageCount === 1 ? "" : "s"}
                  </span>
                  <span className="truncate">
                    {c.documents.length === 0
                      ? "All documents"
                      : c.documents.map((d) => d.originalName).join(", ")}
                  </span>
                </p>
              </Link>
              <button
                onClick={() => void remove(c.id, c.title)}
                disabled={deleting === c.id}
                className="rounded-lg p-2 text-muted hover:bg-white/10 hover:text-rose-400"
                aria-label={`Delete ${c.title}`}
                title="Delete chat"
              >
                {deleting === c.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              </button>
            </div>
          ))}
        </Card>
      )}

      {data && pages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted">
          <span>
            {data.total} conversation{data.total === 1 ? "" : "s"}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft /> Previous
            </Button>
            <span>
              {page} / {pages}
            </span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
