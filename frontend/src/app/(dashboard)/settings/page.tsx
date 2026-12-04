"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormAlert, FormField } from "@/components/ui/form-field";
import { ApiError, authApi } from "@/lib/api";

type Status = { tone: "error" | "success"; message: string } | null;

function useFormState() {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function run(action: () => Promise<string>) {
    setPending(true);
    setStatus(null);
    setFieldErrors({});
    try {
      setStatus({ tone: "success", message: await action() });
      return true;
    } catch (err) {
      setStatus({ tone: "error", message: err instanceof Error ? err.message : "Something went wrong" });
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors);
      return false;
    } finally {
      setPending(false);
    }
  }
  return { pending, status, fieldErrors, run };
}

function ProfileForm() {
  const { user, setUser } = useAuth();
  const { pending, status, fieldErrors, run } = useFormState();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get("name") ?? "");
            void run(async () => {
              const { user } = await authApi.updateProfile({ name });
              setUser(user);
              return "Profile updated";
            });
          }}
        >
          <FormAlert message={status?.message} tone={status?.tone} />
          <FormField label="Full name" name="name" defaultValue={user.name} error={fieldErrors.name} />
          <FormField label="Email" name="email" value={user.email} disabled readOnly />
          <p className="text-xs text-muted">
            Member since {new Date(user.createdAt).toLocaleDateString(undefined, { dateStyle: "long" })}
          </p>
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Save changes
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function PasswordForm() {
  const { pending, status, fieldErrors, run } = useFormState();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            const formEl = e.currentTarget;
            const form = new FormData(formEl);
            const currentPassword = String(form.get("currentPassword") ?? "");
            const newPassword = String(form.get("newPassword") ?? "");
            const confirm = String(form.get("confirmPassword") ?? "");
            const ok = await run(async () => {
              if (newPassword !== confirm) throw new ApiError(400, "Passwords do not match", { confirmPassword: "Passwords do not match" });
              await authApi.changePassword({ currentPassword, newPassword });
              return "Password changed";
            });
            if (ok) formEl.reset();
          }}
        >
          <FormAlert message={status?.message} tone={status?.tone} />
          <FormField label="Current password" name="currentPassword" type="password" autoComplete="current-password" error={fieldErrors.currentPassword} />
          <FormField label="New password" name="newPassword" type="password" autoComplete="new-password" error={fieldErrors.newPassword} />
          <FormField label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" error={fieldErrors.confirmPassword} />
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Update password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        <ProfileForm />
        <PasswordForm />
      </div>
    </div>
  );
}
