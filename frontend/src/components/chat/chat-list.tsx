"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, MessageSquare, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAsync, useDebounced } from "@/hooks/use-async";
import { chatsApi } from "@/lib/chat-api";
import { cn } from "@/lib/utils";

export function relativeTime(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

interface ChatListProps {
  activeId?: string;
  version: number;
  onNew: () => void;
  onDeleted: (id: string) => void;
  className?: string;
}

/** Conversations in the chat sidebar, newest activity first, searchable by title or message text. */
export function ChatList({ activeId, version, onNew, onDeleted, className }: ChatListProps) {
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim(), 300);
  const { data, loading, error, reload } = useAsync(() => chatsApi.list({ q: query || undefined, pageSize: 50 }), [query, version]);
  const [deleting, setDeleting] = useState<string | null>(null);

  async function remove(id: string, title: string) {
    if (!confirm(`Delete "${title}"? This can't be undone.`)) return;
    setDeleting(id);
    try {
      await chatsApi.remove(id);
      onDeleted(id);
      await reload(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not delete the chat");
    } finally {
      setDeleting(null);
    }
  }

  const items = data?.items ?? [];

  return (
    <div className={cn("flex min-h-0 min-w-0 flex-col gap-3", className)}>
      <Button onClick={onNew} className="w-full">
        <Plus /> New chat
      </Button>
      <label className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-sm">
        <Search className="size-4 text-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search chats…"
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted"
        />
      </label>

      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {loading && !data && <Loader2 className="mx-auto mt-6 size-5 animate-spin text-muted" />}
        {error && <p className="px-2 text-xs text-rose-400">{error}</p>}
        {data && !items.length && (
          <p className="px-2 pt-4 text-center text-xs text-muted">{query ? "No chats match your search." : "No conversations yet."}</p>
        )}
        <ul className="flex flex-col gap-1">
          {items.map((c) => (
            <li key={c.id} className="group relative">
              <Link
                href={`/chat/${c.id}`}
                className={cn(
                  "flex flex-col gap-0.5 rounded-xl px-3 py-2 pr-8 hover:bg-white/5",
                  c.id === activeId && "bg-white/10 hover:bg-white/10"
                )}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <MessageSquare className="size-3.5 shrink-0 text-muted" />
                  <span className="truncate">{c.title}</span>
                </span>
                <span className="truncate pl-5.5 text-[11px] text-muted">
                  {relativeTime(c.updatedAt)}
                  {c.documents.length > 0 &&
                    ` · ${c.documents.length === 1 ? c.documents[0].originalName : `${c.documents.length} docs`}`}
                </span>
              </Link>
              <button
                onClick={() => void remove(c.id, c.title)}
                disabled={deleting === c.id}
                className="absolute right-1.5 top-2 rounded-md p-1 text-muted opacity-0 hover:bg-white/10 hover:text-rose-400 focus:opacity-100 group-hover:opacity-100"
                aria-label={`Delete ${c.title}`}
                title="Delete chat"
              >
                {deleting === c.id ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
