import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { GUIDES, type Guide } from "@/lib/guides";
import { GuidePicture, OvernightPicture } from "./guide-figures";
import { GUIDE_TABS, ReadingPage, ReadingStart, keepTogether } from "./reading-page";
import { Reveal } from "./reveal";

/** /guides in the new design: each guide with the picture it opens with. */
export function GuidesReading({ title, lede }: { title: string; lede: string }) {
  return <ReadingPage current="/guides" title={title} lede={lede} tabs={{ label: "Guides", steady: "guides", items: GUIDE_TABS }}>
    {GUIDES.map((guide) => <Reveal as="article" key={guide.slug} className="guide-row">
      <div>
        <h2><Link href={`/guides/${guide.slug}`}>{keepTogether(guide.heading)}</Link></h2>
        <p>{guide.description}</p>
        <span aria-hidden="true" className="guide-go">Read the guide<ArrowRight /></span>
      </div>
      {/* The words beside it say the same, and the whole row is the link. */}
      <div aria-hidden="true" inert><GuidePicture slug={guide.slug} still /></div>
    </Reveal>)}
    <ReadingStart />
  </ReadingPage>;
}

/** One guide in the new design. The text is `src/lib/guides.ts`, as in the current one. */
export function GuideReading({ guide }: { guide: Guide }) {
  return <ReadingPage current={`/guides/${guide.slug}`} title={guide.heading} longTitle lede={guide.lede} tabs={{ label: "Guides", steady: "guides", items: GUIDE_TABS }}>
    <div className="guide-picture empty:hidden"><GuidePicture slug={guide.slug} /></div>
    {guide.sections.map((section) => <ReadingPart key={section.heading} heading={section.heading}>
      {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      {section.heading === "Overnight shifts" && <OvernightPicture />}
    </ReadingPart>)}
    <ReadingStart />
  </ReadingPage>;
}

/** /about in the new design, with the parts the page hands over. */
export function AboutReading({ title, lede, parts }: { title: string; lede: string; parts: { heading: string; body: ReactNode }[] }) {
  return <ReadingPage current="/about" title={title} lede={lede}>
    <div className="is-about">{parts.map(({ heading, body }) => <ReadingPart key={heading} heading={heading}>{body}</ReadingPart>)}</div>
    <ReadingStart />
  </ReadingPage>;
}

function ReadingPart({ heading, children }: { heading: string; children: ReactNode }) {
  return <section className="part">
    <h2>{keepTogether(heading)}</h2>
    <Reveal className="read-text">{children}</Reveal>
  </section>;
}
