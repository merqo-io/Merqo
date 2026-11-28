import {
  authErrorKind,
  authErrorMessage,
  errorReasons,
  weakPasswordMessage,
} from "@merqo/ui";

export { errorReasons, weakPasswordMessage };

/** Supabase's duplicate-signup message; callers treat it as a normal signup. */
export const ALREADY_REGISTERED = /already (registered|been registered)/i;

// Neutral on purpose: naming an existing account would let anyone probe
// which emails are registered.
const NEUTRAL_EMAIL_EXISTS = "Check your email to continue.";

/**
 * Turns a Supabase auth error message into plain user-facing copy through the
 * shared mapper. Unmapped messages are never returned or logged (they can
 * carry emails); only a fixed tag and the optional error `code` are logged,
 * and the caller gets `fallback`.
 */
export function authErrorCopy(
  raw: string | null | undefined,
  fallback: string,
  code?: string,
  reasons?: readonly string[],
): string {
  const error = { message: raw ?? undefined, code, reasons };
  if (!authErrorKind(error)) {
    if (raw) {
      console.error("auth error (unmapped)", { code: code ?? "unknown" });
    }
    return fallback;
  }
  return authErrorMessage(error, "update", {
    overrides: { email_exists: NEUTRAL_EMAIL_EXISTS },
    fallback,
  });
}
