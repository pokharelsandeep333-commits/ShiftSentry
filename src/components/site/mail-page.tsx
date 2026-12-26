import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteBrand } from "./site-brand";
import { SiteGlass } from "./site-glass";
import { SiteShell } from "./site-shell";
import { ThemeButton } from "./theme-button";
import "./mail.css";

/**
 * The new design's page around an email: /auth/confirm, /auth/signed-in,
 * /forgot-password and /reset-password. The whole window is the striped glass,
 * with one `MailBox` in the place of the sign-in box. The current design's twin
 * is `AuthCard`; both keep the same forms and the same rules about when a link
 * is spent (see each page).
 */
export function MailPage({ back = { href: "/login", label: "Back to sign in" }, children }: {
  /** The way out, at the top right. Null where the box itself holds every way on. */
  back?: { href: string; label: string } | null;
  children: ReactNode;
}) {
  return <SiteShell className="mail">
    <SiteGlass light="middle" className="is-fixed" />
    <header className="wrap mail-top">
      <SiteBrand />
      <div>
        <ThemeButton />
        {back && <Link href={back.href} className="mail-back"><ArrowLeft aria-hidden="true" />{back.label}</Link>}
      </div>
    </header>
    <main className="mail-main">{children}</main>
    <footer className="mail-foot">
      <Link href="/privacy">Privacy Policy</Link>
      <Link href="/terms">Terms of Service</Link>
      <Link href="/cookies">Cookies and storage</Link>
    </footer>
  </SiteShell>;
}
