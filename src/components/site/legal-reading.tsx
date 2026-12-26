import { Mail } from "lucide-react";
import Link from "next/link";
import type { LegalDocuments } from "@/lib/legal-documents";
import { LEGAL_VERSION } from "@/lib/legal";
import { LegalContents } from "./legal-contents";
import { LEGAL_TABS, ReadingPage } from "./reading-page";
import { Reveal } from "./reveal";

type Kind = "terms" | "privacy" | "cookies";

/**
 * /privacy, /terms and /cookies in the new design. The words are the published
 * JSON, unchanged, exactly as `LegalDocumentContent` shows them in the current
 * one: this only sets them, so an address, a policy's name or a cookie's name
 * inside a sentence becomes a link or code without a letter moving.
 */
export function LegalReading({ documents, kind }: { documents: LegalDocuments; kind: Kind }) {
  const document = documents[kind];
  // An older version keeps its own address on the way to its siblings.
  const version = documents.version === LEGAL_VERSION ? "" : `?version=${encodeURIComponent(documents.version)}`;
  const words = (text: string) => <LegalText text={text} here={kind} contact={documents.contact} version={version} />;
  const parts = document.sections.map((section) => ({ id: section.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), title: section.title }));

  return <ReadingPage
    current={`/${kind}`}
    title={document.title}
    aside={<p className="read-meta"><b>Effective {documents.effectiveDate}</b><span>Version {documents.version}</span></p>}
    tabs={{ label: "Legal pages", steady: "legal", items: LEGAL_TABS.map((tab) => tab.href === "/open-source-licenses" ? tab : { ...tab, href: tab.href + version }) }}
  >
    <LegalContents parts={parts}>
      <article className="read-text">
        <p className="legal-intro">{words(document.intro)}</p>
        {document.sections.map((section, index) => <section key={section.title} id={parts[index].id} className="legal-part"><Reveal>
          <h2 tabIndex={-1}>{section.title}</h2>
          {section.paragraphs?.map((paragraph) => <p key={paragraph}>{words(paragraph)}</p>)}
          {section.items && <ul className="legal-rows">{section.items.map((item) => <li key={item}>{words(item)}</li>)}</ul>}
          {section.link && <p><a href={section.link.href} className="read-link" rel="noopener noreferrer">{section.link.label}</a></p>}
        </Reveal></section>)}
        <p className="legal-actions">
          <a className="btn" href={`mailto:${documents.contact}`}><Mail aria-hidden="true" />Contact the operator</a>
          <Link className="btn btn--ghost" href="/account">Account tools</Link>
        </p>
      </article>
    </LegalContents>
  </ReadingPage>;
}

const POLICIES: Record<string, Kind> = { "Cookie and Storage Policy": "cookies", "Privacy Policy": "privacy" };
/** The names of our cookies and storage keys, as the Cookies page writes them. */
const STORED_NAME = "sb-<project>-auth-token(?:-code-verifier)?|shiftsentry-(?:next|google-oauth)|shiftsentry:[a-z-]+";

function LegalText({ text, here, contact, version }: { text: string; here: Kind; contact: string; version: string }) {
  const pattern = new RegExp(`(${contact.replaceAll(".", "\\.")}|${Object.keys(POLICIES).join("|")}|${STORED_NAME})`);
  return text.split(pattern).map((part, index) => {
    if (index % 2 === 0) return part;
    if (part === contact) return <a key={index} href={`mailto:${contact}`} className="read-link">{part}</a>;
    const policy = POLICIES[part];
    if (!policy) return <code key={index}>{part}</code>;
    return policy === here ? part : <Link key={index} href={`/${policy}${version}`} className="read-link">{part}</Link>;
  });
}
