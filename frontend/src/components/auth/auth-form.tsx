"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormAlert, FormField } from "@/components/ui/form-field";
import { Logo } from "@/components/layout/logo";
import { ApiError, authApi } from "@/lib/api";

/** Only allow same-site relative redirects (prevents open-redirect via ?next=). */
function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const isLogin = mode === "login";
  const router = useRouter();
  const params = useSearchParams();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");

    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      if (isLogin) await authApi.login({ email, password });
      else await authApi.register({ name: String(form.get("name") ?? ""), email, password });
      router.replace(safeNext(params.get("next")));
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFieldErrors(err.fieldErrors);
      } else {
        setError("Something went wrong. Please try again.");
      }
      setPending(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <Card className="w-full max-w-md p-8">
        <Logo size="lg" className="justify-center" />
        <h1 className="mt-6 text-center text-xl font-semibold">
          {isLogin ? "Sign in to your account" : "Create your account"}
        </h1>
        <p className="mt-1 text-center text-sm text-muted">
          {isLogin ? "Welcome back! Your documents are waiting." : "Start turning documents into insights."}
        </p>

        <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
          <FormAlert message={error} />
          {!isLogin && (
            <FormField label="Full name" name="name" autoComplete="name" placeholder="Jane Doe" error={fieldErrors.name} />
          )}
          <FormField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            error={fieldErrors.email}
          />
          <FormField
            label="Password"
            name="password"
            type="password"
            autoComplete={isLogin ? "current-password" : "new-password"}
            placeholder="••••••••"
            error={fieldErrors.password}
          />
          {!isLogin && <p className="text-xs text-muted">At least 8 characters, including a letter and a number.</p>}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {isLogin ? "Sign in" : "Create account"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          {isLogin ? "Don't have an account? " : "Already have an account? "}
          <Link href={isLogin ? "/register" : "/login"} className="text-blue-400 hover:underline">
            {isLogin ? "Register" : "Sign in"}
          </Link>
        </p>
      </Card>
    </div>
  );
}
