"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ApiError, authApi, UNAUTHORIZED_EVENT, type User } from "@/lib/api";

interface AuthContextValue {
  user: User;
  setUser: (user: User) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** Loads the signed-in user for the dashboard. Children render only once the session is confirmed. */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  const goToLogin = useCallback(async () => {
    // Clear a stale/expired cookie first, otherwise middleware would bounce /login back to /
    await authApi.logout().catch(() => {});
    const next = window.location.pathname + window.location.search;
    router.replace(next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`);
  }, [router]);

  useEffect(() => {
    authApi
      .me()
      .then(({ user }) => setUser(user))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) void goToLogin();
        else setError(err instanceof Error ? err.message : "Something went wrong");
      });
  }, [goToLogin]);

  // Session expired while using the app (any API call got a 401): back to login, then return here
  useEffect(() => {
    let handled = false;
    const onUnauthorized = () => {
      if (handled) return;
      handled = true;
      void goToLogin();
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [goToLogin]);

  const logout = useCallback(async () => {
    await authApi.logout().catch(() => {});
    router.replace("/login");
    router.refresh();
  }, [router]);

  if (error) {
    return (
      <div className="grid min-h-screen place-items-center px-4 text-center">
        <div>
          <p className="text-lg font-semibold">Can&apos;t load your workspace</p>
          <p className="mt-1 text-sm text-muted">{error}</p>
          <button onClick={() => window.location.reload()} className="mt-4 text-sm text-blue-400 hover:underline">
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-8 animate-spin text-blue-400" />
      </div>
    );
  }

  return <AuthContext.Provider value={{ user, setUser, logout }}>{children}</AuthContext.Provider>;
}
