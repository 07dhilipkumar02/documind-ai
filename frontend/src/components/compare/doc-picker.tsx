"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Search } from "lucide-react";
import { DocTypeIcon, pageSummary } from "@/components/documents/doc-meta";
import { useAsync } from "@/hooks/use-async";
import { documentsApi } from "@/lib/api";
import { MAX_COMPARE } from "@/lib/compare-api";
import { cn } from "@/lib/utils";
import { KEYS, KeyBadge } from "./doc-keys";

interface DocPickerProps {
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}

/** Pick 2–4 processed documents; selection order assigns the A/B/C/D keys. */
export function DocPicker({ value, onChange, disabled }: DocPickerProps) {
  const [filter, setFilter] = useState("");
  const { data, loading, error } = useAsync(() => documentsApi.list({ status: "READY", pageSize: 100 }), []);
  const docs = data?.items ?? [];
  const shown = docs.filter((d) => d.originalName.toLowerCase().includes(filter.toLowerCase()));
  const full = value.length >= MAX_COMPARE;

  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : full ? value : [...value, id]);

  if (loading) return <Loader2 className="mx-auto my-6 size-5 animate-spin text-muted" />;
  if (error) return <p className="text-sm text-rose-400">{error}</p>;
  if (docs.length < 2)
    return (
      <p className="rounded-xl bg-white/5 p-4 text-sm text-muted">
        You need at least two processed documents to compare.{" "}
        <Link href="/documents" className="text-blue-400 hover:underline">
          Upload documents
        </Link>
      </p>
    );

  return (
    <div className="space-y-2">
      {docs.length > 6 && (
        <label className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-sm">
          <Search className="size-4 text-muted" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter documents…"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted"
          />
        </label>
      )}
      <ul className="max-h-80 space-y-1 overflow-y-auto pr-1">
        {shown.map((d) => {
          const idx = value.indexOf(d.id);
          const selected = idx >= 0;
          return (
            <li key={d.id}>
              <button
                onClick={() => toggle(d.id)}
                disabled={disabled || (!selected && full)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 text-left hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40",
                  selected && "border-blue-400/40 bg-blue-500/10 hover:bg-blue-500/15"
                )}
                aria-pressed={selected}
              >
                <DocTypeIcon type={d.type} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium" title={d.originalName}>
                    {d.originalName}
                  </span>
                  <span className="text-xs text-muted">{pageSummary(d)}</span>
                </span>
                {selected ? (
                  <KeyBadge k={KEYS[idx]} />
                ) : (
                  <span className="size-5 shrink-0 rounded-md border border-border" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">
        {value.length}/{MAX_COMPARE} selected{value.length < 2 && " · choose at least 2"}
      </p>
    </div>
  );
}
