"use client";

import { useActionState, useEffect } from "react";
import { setPublicDesign } from "@/app/actions/admin";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { useToast } from "@/components/ui/toast-provider";
import { useActionForm } from "@/components/ui/use-action-form";
import { emptySavedFormState, type SavedFormState } from "@/lib/form-state";
import type { PublicDesign } from "@/lib/public-design-memory";
import { keepForm } from "@/lib/save-failure";

const DESIGNS: { value: PublicDesign; name: string; detail: string }[] = [
  { value: "new", name: "New design", detail: "The December 2026 redesign. Visitors get this one unless you choose the other." },
  { value: "current", name: "Previous design", detail: "The public pages as they were before the redesign." },
];

const save = keepForm<SavedFormState>(setPublicDesign, ({ message }) => ({ message, savedAt: null }));

/** Which design every visitor sees on the public pages. `/admin/design` loads it. */
export function DesignView({ live }: { live: PublicDesign }) {
  const [state, dispatch] = useActionState(save, emptySavedFormState);
  const onSubmit = useActionForm(dispatch);
  const { toast } = useToast();
  useEffect(() => {
    if (state.savedAt) toast("Public site design changed");
  }, [state.savedAt, toast]);

  return <>
    <PageHeader title="Public site design" description="For the landing page, sign-in, legal pages, guides, About and the account email pages, all together. Every visitor sees your choice the next time they open one." />
    <Card>
      <CardContent className="pt-2 sm:pt-3">
        <form action={dispatch} onSubmit={onSubmit}>
          <ul className="divide-y">
            {DESIGNS.map(({ value, name, detail }) => <li key={value} data-design={value} className="flex min-h-20 flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-sm font-semibold">{name}</p>
                <p className="text-sm leading-6 text-[var(--muted-foreground)]">{detail}</p>
              </div>
              {value === live ? <Badge variant="success">Live now</Badge>
                : <SubmitButton name="design" value={value} variant="outline" label="Use this design" pendingLabel="Switching…" />}
            </li>)}
          </ul>
          {state.message && <p role="alert" className="pb-3 text-sm font-medium text-[var(--danger-ink)]">{state.message}</p>}
        </form>
      </CardContent>
    </Card>
  </>;
}
