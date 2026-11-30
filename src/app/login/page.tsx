import { signupEnabled } from "@/lib/signup-enabled";
import { LoginClient } from "./login-client";

export default function LoginPage() {
  return <LoginClient signupEnabled={signupEnabled()} />;
}
