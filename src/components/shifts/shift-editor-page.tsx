import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import type { ReturnTarget } from "@/lib/return-path";

/**
 * Adding or editing a shift is an ordinary page: a way back to where it was
 * opened, the page heading, and the form in one card. It used to be a drawer over the log;
 * a page scrolls like every other one, works the same on a phone, and the
 * browser's Back does what people expect.
 */
export function ShiftEditorPage({ title, description, back, children }: { title: string; description?: ReactNode; back: ReturnTarget; children: ReactNode }) {
  return <div className="shift-page">
    {/* From lg the shell's header row leads to Shifts, and Cancel goes back. */}
    <div className="lg:hidden"><Link href={back.href} className="shift-page-back"><ArrowLeft aria-hidden="true" />{back.label}</Link></div>
    <PageHeader title={title} description={description} />
    <div className="shift-log shift-page-card">{children}</div>
  </div>;
}
