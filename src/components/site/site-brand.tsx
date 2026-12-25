import Link from "next/link";
import { BrandGlyph } from "@/components/brand";

/** The logo and the name, linking home. On the landing a click glides to the top (`landing-motion.tsx`). */
export function SiteBrand() {
  return <Link href="/" prefetch={false} aria-label="ShiftSentry home" className="brand"><span aria-hidden="true" className="mark"><BrandGlyph /></span><span>ShiftSentry</span></Link>;
}
