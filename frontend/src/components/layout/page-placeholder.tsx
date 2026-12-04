import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";

export function PagePlaceholder({
  icon: Icon,
  title,
  description,
  phase,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  phase: number;
}) {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <Card className="grid place-items-center px-6 py-20 text-center">
        <div className="grid size-16 place-items-center rounded-2xl bg-primary/15 text-blue-300">
          <Icon className="size-8" />
        </div>
        <p className="mt-4 max-w-md text-muted">{description}</p>
        <span className="mt-3 rounded-lg bg-white/5 px-3 py-1 text-xs text-muted">Coming in Phase {phase}</span>
      </Card>
    </div>
  );
}
