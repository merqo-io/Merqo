import {
  authErrorKind,
  authErrorMessage,
  errorReasons,
  weakPasswordMessage,
} from "@merqo/ui";

export { errorReasons, weakPasswordMessage };

// Neutral on purpose: naming an existing account would let anyone probe
// which emails are registered.
export const NEUTRAL_EMAIL_EXISTS = "Check your email to continue.";

/**
 * Maps an auth error through the shared mapper. Unmapped errors are never
 * shown or logged by message (it can carry emails); only a fixed tag and the
 * error `code` are logged, and the caller gets `fallback`.
 */
export function mapAuthError(
  error: unknown,
  context: Parameters<typeof authErrorMessage>[1],
  fallback: string,
): string {
  if (!authErrorKind(error)) {
    const code = (error as { code?: unknown } | null)?.code;
    console.error("auth error (unmapped)", {
      code: typeof code === "string" ? code : "unknown",
    });
    return fallback;
  }
  return authErrorMessage(error, context, {
    overrides: { email_exists: NEUTRAL_EMAIL_EXISTS },
    fallback,
  });
}

/** Turns a Supabase auth error message into plain user-facing copy. */
export function authErrorCopy(
  raw: string | null | undefined,
  fallback: string,
  code?: string,
  reasons?: readonly string[],
): string {
  if (!raw && !code && !reasons) return fallback;
  return mapAuthError(
    { message: raw ?? undefined, code, reasons },
    "update",
    fallback,
  );
}
