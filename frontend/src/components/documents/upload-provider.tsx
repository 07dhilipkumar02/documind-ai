"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { ACCEPTED_EXTENSIONS, MAX_UPLOAD_MB, documentsApi } from "@/lib/api";

export type UploadStatus = "queued" | "uploading" | "done" | "error";

export interface UploadItem {
  key: string;
  name: string;
  size: number;
  progress: number;
  status: UploadStatus;
  error?: string;
}

interface UploadContextValue {
  uploads: UploadItem[];
  /** Bumped whenever the document set changes; lists use it to refetch. */
  version: number;
  addFiles: (files: FileList | File[]) => void;
  openPicker: () => void;
  clearFinished: () => void;
  notifyChanged: () => void;
}

const UploadContext = createContext<UploadContextValue | null>(null);

export function useUploads() {
  const ctx = useContext(UploadContext);
  if (!ctx) throw new Error("useUploads must be used inside <UploadProvider>");
  return ctx;
}

function validate(file: File): string | undefined {
  const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!ACCEPTED_EXTENSIONS.includes(ext)) return "Unsupported type. Use PDF, DOCX, TXT or PPTX.";
  if (file.size === 0) return "File is empty.";
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `Too large (max ${MAX_UPLOAD_MB} MB).`;
}

/** One upload queue for the whole dashboard; files upload one at a time. */
export function UploadProvider({ children }: { children: React.ReactNode }) {
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [version, setVersion] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const pending = useRef<{ key: string; file: File }[]>([]);
  const running = useRef(false);

  const patch = (key: string, changes: Partial<UploadItem>) =>
    setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...changes } : u)));

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      let next;
      while ((next = pending.current.shift())) {
        const { key, file } = next;
        patch(key, { status: "uploading" });
        try {
          await documentsApi.upload(file, (progress) => patch(key, { progress }));
          patch(key, { status: "done", progress: 100 });
          setVersion((v) => v + 1);
        } catch (err) {
          patch(key, { status: "error", error: err instanceof Error ? err.message : "Upload failed" });
        }
      }
    } finally {
      running.current = false;
    }
  }, []);

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      const items: UploadItem[] = Array.from(files).map((file) => {
        const key = crypto.randomUUID();
        const error = validate(file);
        if (!error) pending.current.push({ key, file });
        return { key, name: file.name, size: file.size, progress: 0, status: error ? "error" : "queued", error };
      });
      setUploads((list) => [...items, ...list]);
      void pump();
    },
    [pump]
  );

  const value: UploadContextValue = {
    uploads,
    version,
    addFiles,
    openPicker: () => inputRef.current?.click(),
    clearFinished: () => setUploads((list) => list.filter((u) => u.status === "queued" || u.status === "uploading")),
    notifyChanged: () => setVersion((v) => v + 1),
  };

  return (
    <UploadContext.Provider value={value}>
      {children}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_EXTENSIONS.join(",")}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) addFiles(e.target.files);
          e.target.value = ""; // allow re-selecting the same file
        }}
      />
    </UploadContext.Provider>
  );
}
