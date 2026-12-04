"use client";

import { useEffect, useRef, useState } from "react";
import { SendHorizontal, Square } from "lucide-react";

const MAX = 4000;

interface ComposerProps {
  onSend: (text: string) => void;
  onStop: () => void;
  streaming: boolean;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}

/** Message box: Enter sends, Shift+Enter adds a line; grows with its content. */
export function Composer({ onSend, onStop, streaming, disabled, placeholder, autoFocus }: ComposerProps) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  useEffect(() => {
    if (autoFocus && !disabled) ref.current?.focus();
  }, [autoFocus, disabled]);

  function submit() {
    const q = text.trim();
    if (q.length < 2 || streaming || disabled) return;
    onSend(q);
    setText("");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex items-end gap-2 rounded-2xl bg-white p-2.5 pl-4 text-slate-800 shadow-lg"
    >
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, MAX))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        rows={1}
        disabled={disabled}
        placeholder={placeholder ?? "Ask a question about your documents..."}
        className="max-h-[200px] flex-1 resize-none bg-transparent py-1.5 text-sm outline-none placeholder:text-slate-400 disabled:opacity-60"
        aria-label="Message"
      />
      {text.length > MAX * 0.9 && <span className="pb-2 text-[11px] text-slate-400">{MAX - text.length}</span>}
      {streaming ? (
        <button
          type="button"
          onClick={onStop}
          className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-800 text-white hover:bg-slate-700"
          aria-label="Stop generating"
          title="Stop"
        >
          <Square className="size-3.5 fill-current" />
        </button>
      ) : (
        <button
          type="submit"
          disabled={text.trim().length < 2 || disabled}
          className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-white hover:bg-primary-hover disabled:opacity-40"
          aria-label="Send"
        >
          <SendHorizontal className="size-4" />
        </button>
      )}
    </form>
  );
}
