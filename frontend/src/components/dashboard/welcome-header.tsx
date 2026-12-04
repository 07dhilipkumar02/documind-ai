"use client";

import { useAuth } from "@/components/auth/auth-provider";

export function WelcomeHeader() {
  const { user } = useAuth();
  const firstName = user.name.split(" ")[0];
  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Welcome back, {firstName}!</h1>
      <p className="mt-1 text-muted">Your AI document assistant is ready.</p>
    </div>
  );
}
