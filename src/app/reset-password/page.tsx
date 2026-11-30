"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { authErrorCopy, errorReasons } from "@/lib/auth-error-copy";
import {
  AuthShell,
  PasswordRequirementsHint,
  ResetPasswordForm,
} from "@merqo/ui";
import { Wordmark } from "@/components/brand/wordmark";

const UPDATE_FAILED = "Could not update your password. Try again.";

// Reached from the password-reset email → /auth/callback establishes a recovery
// session and forwards here. We update the password on that session, then land
// the user on the dashboard.
export default function ResetPasswordPage() {
  const router = useRouter();

  async function updatePassword(password: string) {
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return { error };
    router.push("/post-login");
    router.refresh();
  }

  return (
    <AuthShell
      wordmark={<Wordmark className="text-3xl" />}
      title="Choose a new password"
      subtitle="Enter it twice to confirm."
    >
      <ResetPasswordForm
        onSubmit={updatePassword}
        mapError={(raw) => authErrorCopy(raw, UPDATE_FAILED)}
        mapErrorObject={(error) => {
          const e = error as { message?: string; code?: string };
          return authErrorCopy(
            e.message,
            UPDATE_FAILED,
            e.code,
            errorReasons(error as Parameters<typeof errorReasons>[0]),
          );
        }}
        errorFallback={UPDATE_FAILED}
        passwordLabelSlot={<PasswordRequirementsHint />}
      />
    </AuthShell>
  );
}
