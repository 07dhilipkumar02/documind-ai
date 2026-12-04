import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-xl border border-border bg-white/5 px-3 text-sm placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/60",
        className
      )}
      {...props}
    />
  );
}
