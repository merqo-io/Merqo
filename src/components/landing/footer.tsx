import Link from "next/link";
import { Footer as SharedFooter } from "@merqo/ui";
import { Wordmark } from "@/components/brand/wordmark";

/**
 * merqo's landing footer: `@merqo/ui`'s shared `Footer` plus this app's own
 * wordmark and strings. merqo is the hub rather than a kit, so it overrides
 * the copyright line and the sign-in label, which otherwise read
 * "a Merqo kit" and "Vendor sign in". The signed-in dashboard and admin
 * shells leave the sign-in link off. Pages that render `BackToTop` pass
 * `reserveBackToTop` so the fixed button never covers the footer links.
 */
export function Footer({
  showSignIn = true,
  reserveBackToTop = false,
}: {
  showSignIn?: boolean;
  reserveBackToTop?: boolean;
}) {
  return (
    <SharedFooter
      kitName="merqo"
      layout="compact"
      tagline={"Simple tools for Singapore’s small sellers."}
      copyright={`© ${new Date().getFullYear()} merqo`}
      signInLabel="Sign in →"
      showSignIn={showSignIn}
      reserveBackToTop={reserveBackToTop}
      faqHref="/faq"
      wordmark={
        <Link
          href="/"
          aria-label="merqo home"
          className="transition-opacity hover:opacity-80"
        >
          <Wordmark className="text-xl" />
        </Link>
      }
    />
  );
}
