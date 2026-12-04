"use client";

import { useMemo } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useStats } from "./stats-overview";

/** Buckets timestamps into the last 7 days in the viewer's local timezone. */
function lastSevenDays(uploads: string[], questions: string[]) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (6 - i));
    return { start: d.getTime(), day: d.toLocaleDateString(undefined, { weekday: "short" }), uploads: 0, questions: 0 };
  });
  const place = (iso: string, key: "uploads" | "questions") => {
    const t = new Date(iso).getTime();
    for (let i = days.length - 1; i >= 0; i--) {
      if (t >= days[i].start) {
        days[i][key]++;
        return;
      }
    }
  };
  uploads.forEach((t) => place(t, "uploads"));
  questions.forEach((t) => place(t, "questions"));
  return days;
}

export function ActivityChart() {
  const stats = useStats();
  const data = useMemo(
    () => lastSevenDays(stats?.activity.uploads ?? [], stats?.activity.questions ?? []),
    [stats]
  );

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Weekly Activity</CardTitle>
        <div className="flex gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-blue-500" /> Questions
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-400" /> Uploads
          </span>
        </div>
      </CardHeader>
      <CardContent className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ left: -20, right: 8, top: 8 }}>
            <defs>
              <linearGradient id="q" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.4} />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="u" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#34d399" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#34d399" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(148,163,255,0.08)" vertical={false} />
            <XAxis dataKey="day" stroke="#94a3c8" fontSize={12} tickLine={false} axisLine={false} />
            <YAxis stroke="#94a3c8" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip
              contentStyle={{
                background: "#151c3d",
                border: "1px solid rgba(148,163,255,0.2)",
                borderRadius: 12,
                color: "#eef2ff",
              }}
            />
            <Area type="monotone" dataKey="questions" name="Questions" stroke="#3b82f6" strokeWidth={2} fill="url(#q)" />
            <Area type="monotone" dataKey="uploads" name="Uploads" stroke="#34d399" strokeWidth={2} fill="url(#u)" />
          </AreaChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
