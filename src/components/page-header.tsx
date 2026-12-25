import type { ReactNode } from "react";

/**
 * What sits under a section's own name, which the shell draws in its header
 * row (`PageTitle` in app-shell.tsx): a sentence about the page and its one
 * main action. Renders nothing when there is neither.
 */
export function PageIntro({ description, actions }: { description?: string; actions?: ReactNode }) {
  if (!description && !actions) return null;
  return <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
    {description && <p className="max-w-2xl text-sm leading-6 text-[var(--muted-foreground)] [overflow-wrap:anywhere]">{description}</p>}
    {actions && <div className="shrink-0 sm:ml-auto">{actions}</div>}
  </div>;
}

/**
 * The heading of a page within a section (a form, a timesheet, a game room),
 * the same size as a section's own. No kicker above the title: a small
 * uppercase label over a heading only repeated it ("Preferences" over Settings)
 * and was the most template-looking thing on each page. The title carries
 * itself; anything a label used to say that the title does not belongs in the
 * description.
 */
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
    <div className="min-w-0">
      <h1 className="font-display text-[1.75rem] font-semibold leading-9 tracking-[-0.03em] [overflow-wrap:anywhere]">{title}</h1>
      {description && <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[var(--muted-foreground)] [overflow-wrap:anywhere]">{description}</p>}
    </div>
    {actions && <div className="shrink-0">{actions}</div>}
  </div>;
}
