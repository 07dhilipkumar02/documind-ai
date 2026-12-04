"use client";

import { useState } from "react";
import { CheckCircle2, CloudUpload, Loader2, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useUploads, type UploadItem } from "@/components/documents/upload-provider";
import { MAX_UPLOAD_MB } from "@/lib/api";
import { cn, formatBytes } from "@/lib/utils";

function UploadRow({ item }: { item: UploadItem }) {
  return (
    <li className="rounded-xl bg-white/5 px-3 py-2 text-sm">
      <div className="flex items-center gap-2">
        {item.status === "done" && <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />}
        {item.status === "error" && <XCircle className="size-4 shrink-0 text-rose-400" />}
        {(item.status === "uploading" || item.status === "queued") && (
          <Loader2 className="size-4 shrink-0 animate-spin text-blue-400" />
        )}
        <span className="min-w-0 flex-1 truncate" title={item.name}>
          {item.name}
        </span>
        <span className="shrink-0 text-xs text-muted">
          {item.status === "uploading" ? `${item.progress}%` : item.status === "queued" ? "Queued" : formatBytes(item.size)}
        </span>
      </div>
      {item.status === "uploading" && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${item.progress}%` }} />
        </div>
      )}
      {item.error && <p className="mt-1 text-xs text-rose-400">{item.error}</p>}
    </li>
  );
}

export function UploadCard() {
  const { uploads, addFiles, openPicker, clearFinished } = useUploads();
  const [dragging, setDragging] = useState(false);
  const busy = uploads.some((u) => u.status === "uploading" || u.status === "queued");
  const hasFinished = uploads.some((u) => u.status === "done" || u.status === "error");

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>Upload &amp; Analyze</CardTitle>
        {hasFinished && (
          <button onClick={clearFinished} className="text-xs text-muted hover:text-foreground">
            Clear
          </button>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        <div
          role="button"
          tabIndex={0}
          onClick={openPicker}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && openPicker()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
          }}
          className={cn(
            "flex flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border px-4 py-8 text-center transition-colors hover:border-primary/60 hover:bg-white/2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
            dragging && "border-primary bg-primary/10"
          )}
        >
          <CloudUpload className="size-12 text-slate-300" strokeWidth={1.25} />
          <p className="mt-3 text-sm">
            Drag &amp; drop your documents here
            <br />
            or <span className="text-blue-400">click to browse</span>
          </p>
          <p className="mt-3 text-xs text-muted">Supports: PDF, DOCX, TXT, PPTX · up to {MAX_UPLOAD_MB} MB</p>
        </div>

        {uploads.length > 0 && (
          <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto pr-1">
            {uploads.map((u) => (
              <UploadRow key={u.key} item={u} />
            ))}
          </ul>
        )}

        <Button variant="accent" className="mx-auto mt-4 w-48" onClick={openPicker}>
          {busy && <Loader2 className="animate-spin" />}
          {busy ? "Uploading..." : "Upload Document"}
        </Button>
      </CardContent>
    </Card>
  );
}
