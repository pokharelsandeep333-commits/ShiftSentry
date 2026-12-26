import { ViewTransition } from "react";
import { SiteLanding } from "@/components/site/landing/site-landing";
import { SiteAccountProvider } from "@/components/site/site-account";
import { WelcomeLanding } from "@/components/welcome/welcome-landing";
import { getPublicDesign } from "@/lib/public-design";
import { getSiteAccount } from "@/lib/site-account";

/**
 * The public home page. `src/proxy.ts` rewrites a signed-out visit to `/` here;
 * signed-in visitors get their dashboard at the same URL. The page itself lives
 * in `WelcomeLanding`, or in `SiteLanding` when an admin has the public pages on
 * the new design.
 *
 * The boundary is the front page's half of the move to /login: on a
 * `to-login` navigation (the `SignInLink`s) the page fades out while the
 * clicked button opens into the sign-in box. Nothing else about it animates:
 * coming back, the page is simply there underneath the sign-in page as that
 * fades away, and plays its own intro.
 */
export const metadata = {
  title: "ShiftSentry | Work hours tracker for every job you have",
  description: "Track hours across every job, get warned before you pass your weekly limit, and see what you earned after tax. A free work hours tracker for students.",
};

export default async function WelcomePage() {
  const design = await getPublicDesign();
  return <ViewTransition exit={{ "to-login": "page-leave", default: "none" }} default="none">
    {design === "new" ? <SiteAccountProvider account={await getSiteAccount()}><SiteLanding /></SiteAccountProvider> : <WelcomeLanding />}
  </ViewTransition>;
}
