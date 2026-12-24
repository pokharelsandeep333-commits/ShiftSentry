import Link from "next/link";
import { ChevronRight, Download, FileText, Trash2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The account tools live on /account, outside the workspace, because they must
 * keep working before the agreement is accepted and while the workspace is
 * disabled. These rows are the way in from here; each lands on its own card.
 */
const ACCOUNT_LINKS: { href: string; icon: LucideIcon; title: string; description: string; danger?: boolean }[] = [
  { href: "/account#export", icon: Download, title: "Download your data", description: "A JSON copy of your profile, jobs, shifts, notes and more." },
  { href: "/account#agreements", icon: FileText, title: "Agreements", description: "The Terms and Privacy Policy versions you accepted." },
  { href: "/account#delete", icon: Trash2, title: "Delete your account", description: "Permanently remove your account and records.", danger: true },
];

export function AccountLinks() {
  return <ul className="divide-y overflow-clip rounded-2xl border">
    {ACCOUNT_LINKS.map((item) => {
      const Icon = item.icon;
      return <li key={item.href}>
        <Link href={item.href} className="group flex min-h-18 items-center gap-3.5 px-4 py-3 transition-colors hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)]">
          <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", item.danger ? "bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] text-[var(--danger)]" : "bg-[var(--surface-subtle)] text-[var(--muted-foreground)] group-hover:text-[var(--foreground)]")}><Icon className="size-4" aria-hidden="true" /></span>
          <span className="min-w-0 flex-1">
            <span className={cn("block text-sm font-semibold", item.danger && "text-[var(--danger)]")}>{item.title}</span>
            <span className="block text-[13px] leading-5 text-[var(--muted-foreground)]">{item.description}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-[var(--muted-foreground)] transition-[translate] group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </li>;
    })}
  </ul>;
}
