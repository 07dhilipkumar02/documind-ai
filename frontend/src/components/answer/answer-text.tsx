"use client";

import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Source } from "@/lib/ask";
import { cn } from "@/lib/utils";
import { linkCitations } from "@/lib/citations";

interface AnswerTextProps {
  text: string;
  sources: Source[];
  streaming?: boolean;
  onCite?: (source: Source) => void;
  activeChunkId?: string | null;
}

/** Renders a model answer (Markdown) with clickable citation chips and a typing cursor while streaming. */
export function AnswerText({ text, sources, streaming, onCite, activeChunkId }: AnswerTextProps) {
  return (
    <div className="text-sm leading-relaxed text-slate-200 [&_li]:ml-4 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:space-y-1 [&_p+p]:mt-2 [&_strong]:font-semibold [&_strong]:text-white [&_ul]:my-2 [&_ul]:list-disc [&_ul]:space-y-1">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        // Keep our own cite: links; everything else goes through the default sanitizer
        // (strips javascript: etc. — answers can echo text from untrusted documents)
        urlTransform={(url) => (/^cite:\d+$/.test(url) ? url : defaultUrlTransform(url))}
        components={{
          a({ href, children }) {
            if (href?.startsWith("cite:")) {
              const source = sources[Number(href.slice(5)) - 1];
              if (!source) return <>{children}</>;
              const label = `${source.documentName}${source.pageNumber != null ? `, ${source.pageUnit.toLowerCase()} ${source.pageNumber}` : ""}`;
              return (
                <button
                  type="button"
                  onClick={() => onCite?.(source)}
                  title={label}
                  className={cn(
                    "mx-0.5 inline-flex h-4 min-w-4 -translate-y-1 items-center justify-center rounded bg-blue-500/25 px-1 text-[10px] font-semibold text-blue-200 hover:bg-blue-500/50",
                    activeChunkId === source.chunkId && "bg-blue-500 text-white"
                  )}
                >
                  {source.index}
                </button>
              );
            }
            // Never let model output open arbitrary links in-app
            return (
              <a href={href} target="_blank" rel="noreferrer noopener" className="text-blue-400 underline">
                {children}
              </a>
            );
          },
        }}
      >
        {linkCitations(text, sources.length)}
      </ReactMarkdown>
      {streaming && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-blue-400 align-middle" />}
    </div>
  );
}
