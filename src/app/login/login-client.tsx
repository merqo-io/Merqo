"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { mapAuthError } from "@/lib/auth-error-copy";
import { signInWithPasswordAction } from "@/app/actions/auth";
import { Wordmark } from "@/components/brand/wordmark";
import {
  AuthShell,
  authErrorKind,
  FestiveLoginDecoration,
  FestiveMotif,
  LoginForm,
  PasswordRequirementsHint,
  type LoginCredentials,
  type LoginErrorContext,
  type LoginMode,
} from "@merqo/ui";

const LINK_ERROR = "That link is invalid or has expired. Request a new one.";

// Written for users by signInWithPasswordAction itself, so safe to show as is.
const OWN_MESSAGES: ReadonlySet<string> = new Set([
  "Enter your email and password.",
  "Too many sign-in attempts. Try again in a few minutes.",
]);

const FALLBACKS: Record<LoginErrorContext, string> = {
  signin: "Could not sign in. Try again.",
  signup: "Could not create your account. Try again.",
  oauth: "Could not sign in with Google. Try again.",
  reset: "Could not send a reset link. Try again.",
};

function mapErrorObject(error: unknown, context: LoginErrorContext): string {
  return mapAuthError(error, context, FALLBACKS[context]);
}

function mapError(raw: string, context: LoginErrorContext): string {
  if (OWN_MESSAGES.has(raw)) return raw;
  return mapErrorObject({ message: raw }, context);
}

export function LoginClient({ signupEnabled }: { signupEnabled: boolean }) {
  const router = useRouter();
  const linkExpired = useSearchParams().get("error") === "link";
  const [mode, setMode] = useState<LoginMode>("signin");
  const isSignin = !signupEnabled || mode === "signin";

  async function signInWithGoogle() {
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        queryParams: { hl: "en" },
      },
    });
    // On success the browser navigates to Google; only an early error lands here.
    if (error) return { error };
  }

  async function signUp({ email, password }: LoginCredentials) {
    const supabase = createClient();
    // Land the confirmation-email link back on merqo: the project's Site URL
    // points at another kit (shared Supabase), so without this the confirm
    // link would bounce the vendor to the wrong app.
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      // Same screen as a fresh signup so the page never reveals whether
      // the email already has an account.
      if (authErrorKind(error) === "email_exists")
        return { confirmEmail: email };
      return { error };
    }
    // Email confirmation on means no session yet, so show "check your email"
    // instead of bouncing to a dashboard the user can't reach.
    if (!data.session) return { confirmEmail: email };
    router.push("/post-login");
    router.refresh();
  }

  async function signIn({ email, password }: LoginCredentials) {
    const result = await signInWithPasswordAction({ email, password });
    if (result.error) return result.error;
    router.push("/post-login");
    router.refresh();
  }

  // The link lands on /auth/callback, which establishes a recovery session and
  // forwards to /reset-password.
  async function sendReset(email: string) {
    const supabase = createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    if (error) return { error };
    return {
      notice: `We sent a password reset link to ${email}. Open it to choose a new password.`,
    };
  }

  return (
    <AuthShell
      wordmark={
        <span className="relative inline-block">
          <Wordmark className="text-3xl" />
          <FestiveMotif />
        </span>
      }
      // No `now`: the device clock alone decides here, so there is nothing to
      // hydrate differently.
      signature={<FestiveMotif placement="corner" />}
      decoration={<FestiveLoginDecoration />}
      tagline="Run your business from one place."
      title={isSignin ? "Welcome back" : "Create your account"}
      subtitle={
        isSignin
          ? "Sign in to your merqo dashboard."
          : "Set up a merqo account in seconds."
      }
    >
      <LoginForm
        onPasswordSignIn={signIn}
        // Omitting the sign-up handler makes LoginForm drop the toggle and
        // stay in sign-in mode, whatever the URL says.
        onPasswordSignUp={signupEnabled ? signUp : undefined}
        onGoogleSignIn={signInWithGoogle}
        onForgotPassword={sendReset}
        onModeChange={setMode}
        mapError={mapError}
        mapErrorObject={mapErrorObject}
        connectErrorMessage={FALLBACKS.signin}
        initialError={linkExpired ? LINK_ERROR : undefined}
        emailPlaceholder="you@business.sg"
        passwordPlaceholder="••••••••"
        modeTogglePrompt={{
          signin: "New to merqo?",
          signup: "Already have an account?",
        }}
        passwordLabelSlot={(m) =>
          m === "signup" ? <PasswordRequirementsHint /> : null
        }
      />
    </AuthShell>
  );
}
