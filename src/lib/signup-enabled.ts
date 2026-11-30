// Preview deployments (staging included) have Supabase signups switched off,
// so offering the form there would only produce errors. Unset (local dev) and
// production keep it.
export function signupEnabled(): boolean {
  return process.env.VERCEL_ENV !== "preview";
}
