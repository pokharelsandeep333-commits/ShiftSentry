"use client";

import { useState } from "react";
import { ChevronDown, ExternalLink, Search } from "lucide-react";
import { NoticeContent } from "@/components/licenses/license-browser";
import type { LicenseCatalog, LicenseEntry } from "@/lib/license-types";

const PAGE_SIZE = 20;
/** License types with a filter of their own; the rest share "Others". */
const NAMED_KINDS = 5;
const OTHERS = "others";

/**
 * /open-source-licenses in the new design: the same catalog and the same
 * notices as `LicenseBrowser` (`NoticeContent` loads a text only when its row
 * opens), with the license types as a filter beside the list.
 */
export function LicenseLibrary({ catalog, intro, about, closing }: { catalog: LicenseCatalog; intro: string; about: string; closing: string }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const [visible, setVisible] = useState(PAGE_SIZE);

  const counts = new Map<string, number>();
  for (const { license } of catalog.packages) counts.set(license, (counts.get(license) ?? 0) + 1);
  const named = [...counts].sort((a, b) => b[1] - a[1]).slice(0, NAMED_KINDS);
  const names = new Set(named.map(([license]) => license));
  const others = catalog.packages.length - named.reduce((sum, [, count]) => sum + count, 0);
  const kinds: { id: string | null; label: string; count: number }[] = [
    { id: null, label: "All licenses", count: catalog.packages.length },
    ...named.map(([license, count]) => ({ id: license, label: license, count })),
    ...(others ? [{ id: OTHERS, label: "Others", count: others }] : []),
  ];

  const search = query.trim().toLowerCase();
  const matches = catalog.packages.filter((entry) => (kind === null || (kind === OTHERS ? !names.has(entry.license) : entry.license === kind)) && `${entry.name} ${entry.version} ${entry.license}`.toLowerCase().includes(search));
  const left = matches.length - visible;

  return <div className="lic">
    <div className="lic-side">
      <div className="lic-find">
        <Search aria-hidden="true" />
        <input type="search" aria-label="Search libraries or licenses" placeholder="Search libraries" autoComplete="off" value={query} onChange={(event) => { setQuery(event.target.value); setVisible(PAGE_SIZE); }} />
      </div>
      <div role="group" aria-label="License" className="lic-kinds">{kinds.map(({ id, label, count }) => <button key={label} type="button" aria-pressed={kind === id} onClick={() => { setKind(id); setVisible(PAGE_SIZE); }}>{label}<span>{count}</span></button>)}</div>
    </div>
    <div className="min-w-0">
      <p className="legal-intro lic-intro">{intro}</p>
      <p className="lic-note">{about}</p>
      <p role="status" className="lic-count">{!matches.length ? "No matching libraries. Try a package name or a license such as MIT."
        : search || kind ? `${matches.length} ${matches.length === 1 ? "library matches" : "libraries match"} your search`
          : `${catalog.packages.length} libraries. Select a library to read its notices.`}</p>
      <div>{matches.slice(0, visible).map((entry) => <LicenseRow key={`${entry.name}@${entry.version}`} entry={entry} />)}</div>
      {left > 0 && <button type="button" className="btn btn--ghost mt-5" onClick={() => setVisible(visible + PAGE_SIZE)}>Show {Math.min(PAGE_SIZE, left)} more libraries</button>}
      <h2>Image processing notices</h2>
      <p className="lic-note mb-4">Additional acknowledgments and full license texts for the native libraries used in image processing.</p>
      <div>{catalog.native.map((entry) => <LicenseRow key={entry.name} entry={entry} />)}</div>
      <p className="lic-note mt-10">{closing}</p>
      <noscript><p className="lic-note mt-4">Enable JavaScript to search and expand individual notices, or use the complete notices download above.</p></noscript>
    </div>
  </div>;
}

function LicenseRow({ entry }: { entry: LicenseEntry }) {
  const [open, setOpen] = useState(false);
  return <details className="lic-row" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><div><b>{entry.name}</b>{entry.version && <small>{entry.version}</small>}</div><span>{entry.license}</span><ChevronDown aria-hidden="true" /></summary>
    <div className="lic-body">
      {entry.source && <a href={entry.source} target="_blank" rel="noopener noreferrer" className="read-link inline-flex min-h-11 items-center gap-2 text-sm sm:min-h-0">Project source<ExternalLink aria-hidden="true" className="size-3.5" /><span className="sr-only"> (opens in a new tab)</span></a>}
      {open && <NoticeContent url={entry.noticeUrl} />}
    </div>
  </details>;
}
