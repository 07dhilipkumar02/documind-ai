"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Catches rendering errors in dashboard pages so one broken widget doesn't blank the app. */
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="grid min-h-[60vh] place-items-center px-4 text-center">
      <div className="max-w-md">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-rose-500/15">
          <AlertTriangle className="size-7 text-rose-300" />
        </div>
        <h1 className="mt-4 text-xl font-semibold">This page ran into a problem</h1>
        <p className="mt-2 text-sm text-muted">
          Your documents and chats are safe. Try again, or go back to the dashboard.
        </p>
        {error.digest && <p className="mt-2 text-xs text-muted">Reference: {error.digest}</p>}
        <div className="mt-6 flex justify-center gap-3">
          <Button onClick={reset}>
            <RotateCw /> Try again
          </Button>
          <Button variant="outline" asChild>
            <Link href="/">Dashboard</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
