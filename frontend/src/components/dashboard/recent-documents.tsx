"use client";

import Link from "next/link";
import { FileUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DocStatusBadge, DocTypeIcon, OcrBadge, formatDate, isPending, pageSummary } from "@/components/documents/doc-meta";
import { useUploads } from "@/components/documents/upload-provider";
import { useAsync, usePolling } from "@/hooks/use-async";
import { documentsApi } from "@/lib/api";
import { formatBytes } from "@/lib/utils";

export function RecentDocuments({ limit = 5 }: { limit?: number }) {
  const { version, openPicker } = useUploads();
  const { data, error, loading, reload } = useAsync(() => documentsApi.list({ pageSize: limit }), [limit, version]);
  usePolling(!!data?.items.some((d) => isPending(d.status)), () => void reload(true));

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Recent Documents</CardTitle>
        <Link href="/documents" className="text-sm text-blue-400 hover:underline">
          View all
        </Link>
      </CardHeader>
      <CardContent className="space-y-2">
        {error && <p className="text-sm text-rose-400">{error}</p>}

        {loading && !data &&
          Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-white/5" />)}

        {data?.items.length === 0 && (
          <div className="flex flex-col items-center py-8 text-center">
            <FileUp className="size-8 text-muted" />
            <p className="mt-2 text-sm text-muted">No documents yet.</p>
            <button onClick={openPicker} className="mt-1 text-sm text-blue-400 hover:underline">
              Upload your first document
            </button>
          </div>
        )}

        {data?.items.map((d) => (
          <Link
            key={d.id}
            href={`/documents/${d.id}`}
            className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/5"
          >
            <DocTypeIcon type={d.type} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={d.originalName}>
                {d.originalName}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <span>
                  {[pageSummary(d), formatBytes(d.sizeBytes), formatDate(d.createdAt)].filter(Boolean).join(" · ")}
                </span>
                {d.usedOcr && <OcrBadge />}
              </p>
            </div>
            <DocStatusBadge status={d.status} error={d.error} />
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
