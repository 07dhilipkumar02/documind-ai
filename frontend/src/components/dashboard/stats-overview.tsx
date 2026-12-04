"use client";

import { createContext, useCallback, useContext } from "react";
import { CircleCheck, Clock, FileText, MessageCircleMore } from "lucide-react";
import { StatCard } from "./stat-card";
import { useUploads } from "@/components/documents/upload-provider";
import { useAsync } from "@/hooks/use-async";
import { documentsApi, type DocumentStats } from "@/lib/api";

const StatsContext = createContext<DocumentStats | null>(null);
const RefreshContext = createContext<() => void>(() => {});
export const useStats = () => useContext(StatsContext);
/** Re-fetch the dashboard stats in the background (e.g. after a question is answered). */
export const useRefreshStats = () => useContext(RefreshContext);

/** Fetches dashboard stats and shares them with the stat cards and the activity chart. */
export function StatsProvider({ children }: { children: React.ReactNode }) {
  const { version } = useUploads();
  const { data, reload } = useAsync(() => documentsApi.stats(), [version]);
  const refresh = useCallback(() => void reload(true), [reload]);
  return (
    <RefreshContext.Provider value={refresh}>
      <StatsContext.Provider value={data}>{children}</StatsContext.Provider>
    </RefreshContext.Provider>
  );
}

export function StatsOverview() {
  const stats = useStats();
  const v = (n: number | undefined) => (stats ? String(n ?? 0) : "–");
  const a = stats?.answers;

  // Accuracy: share of rated answers marked helpful once there are ratings; until then, the share
  // of answers that were backed by citations from the documents.
  const accuracy = !a?.count
    ? { value: "–", hint: stats ? "After your first chat" : undefined }
    : a.ratings > 0 && a.helpfulRate != null
      ? { value: `${Math.round(a.helpfulRate * 100)}%`, hint: `Helpful, from ${a.ratings} rating${a.ratings > 1 ? "s" : ""}` }
      : { value: `${Math.round((a.groundedRate ?? 0) * 100)}%`, hint: "Answers backed by citations" };

  return (
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        icon={FileText}
        tone="violet"
        value={v(stats?.documents)}
        label="Documents"
        delta={stats ? `+${stats.documentsThisWeek} this week` : undefined}
      />
      <StatCard
        icon={MessageCircleMore}
        tone="emerald"
        value={v(stats?.questions)}
        label="Questions"
        delta={stats ? `+${stats.questionsThisWeek} this week` : undefined}
      />
      <StatCard icon={CircleCheck} tone="blue" value={accuracy.value} label="Accuracy" hint={accuracy.hint} />
      <StatCard
        icon={Clock}
        tone="orange"
        value={a?.count && a.avgResponseMs != null ? `${(a.avgResponseMs / 1000).toFixed(1)}s` : "–"}
        label="Avg Response"
        hint={a?.count ? `Last 30 days, ${a.count} answer${a.count > 1 ? "s" : ""}` : stats ? "After your first chat" : undefined}
      />
    </section>
  );
}
