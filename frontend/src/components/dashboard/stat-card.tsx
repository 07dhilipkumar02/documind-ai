import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const tones = {
  violet: { card: "from-violet-500/20", icon: "bg-violet-500/25 text-violet-300" },
  emerald: { card: "from-emerald-500/20", icon: "bg-emerald-500/25 text-emerald-300" },
  blue: { card: "from-blue-500/25", icon: "bg-blue-500 text-white" },
  orange: { card: "from-orange-500/20", icon: "bg-orange-500/90 text-white" },
};

interface StatCardProps {
  icon: LucideIcon;
  value: string | number;
  label: string;
  delta?: string;
  hint?: string;
  tone: keyof typeof tones;
}

export function StatCard({ icon: Icon, value, label, delta, hint, tone }: StatCardProps) {
  const t = tones[tone];
  return (
    <div
      className={cn(
        "glass flex items-center gap-4 rounded-2xl bg-gradient-to-br to-transparent p-5",
        t.card
      )}
    >
      <div className={cn("grid size-12 place-items-center rounded-full", t.icon)}>
        <Icon className="size-6" />
      </div>
      <div>
        <p className="text-2xl font-bold leading-none">{value}</p>
        <p className="mt-1 text-sm text-muted">{label}</p>
        {delta && <p className="mt-0.5 text-xs font-medium text-emerald-400">{delta}</p>}
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
    </div>
  );
}
