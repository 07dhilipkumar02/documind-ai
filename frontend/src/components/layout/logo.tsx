import { BrainCircuit, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  const box = size === "lg" ? "size-12" : "size-9";
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        className={cn(
          "relative grid place-items-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-indigo-500/30 ring-1 ring-cyan-300/30",
          box
        )}
      >
        <FileText className="size-5 text-cyan-300" />
        <BrainCircuit className="absolute -bottom-1 -right-1 size-4 text-indigo-300" />
      </div>
      <span className={cn("font-semibold tracking-tight", size === "lg" ? "text-2xl" : "text-lg")}>
        DocuMind <span className="text-indigo-400">AI</span>
      </span>
    </div>
  );
}
