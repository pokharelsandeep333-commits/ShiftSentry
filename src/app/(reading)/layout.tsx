import type { ReactNode } from "react";
import { DrawnWith } from "@/components/public-design-frame";
import { ReadingFrame } from "@/components/site/reading-page";
import { SiteAccountProvider } from "@/components/site/site-account";
import { getPublicDesign } from "@/lib/public-design";
import { getSiteAccount } from "@/lib/site-account";

/**
 * The frame of the public reading pages: legal, licenses, guides and About.
 * In the new design the glass, the top bar and the footer are drawn here, so
 * they stay as they are while you go from page to page and only the title and
 * the sheet change. The current design's pages bring their own frame.
 */
export default async function ReadingLayout({ children }: { children: ReactNode }) {
  const design = await getPublicDesign();
  return <DrawnWith design={design}>
    {design === "new" ? <SiteAccountProvider account={await getSiteAccount()}><ReadingFrame>{children}</ReadingFrame></SiteAccountProvider> : children}
  </DrawnWith>;
}
