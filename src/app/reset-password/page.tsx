"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { NEUTRAL_EMAIL_EXISTS } from "@/lib/auth-error-copy";
import {
  AuthShell,
  authErrorMessage,
  PasswordRequirementsHint,
  ResetPasswordForm,
} from "@merqo/ui";
import { Wordmark } from "@/components/brand/wordmark";

const UPDATE_FAILED = "Could not update your password. Try again.";

function updateErrorCopy(error: unknown): string {
  return authErrorMessage(error, "update", {
    overrides: { email_exists: NEUTRAL_EMAIL_EXISTS },
    fallback: UPDATE_FAILED,
  });
}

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
        mapError={(raw) => updateErrorCopy({ message: raw })}
        mapErrorObject={updateErrorCopy}
        errorFallback={UPDATE_FAILED}
        passwordLabelSlot={<PasswordRequirementsHint />}
      />
    </AuthShell>
  );
}
