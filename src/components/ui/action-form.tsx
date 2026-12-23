"use client";

import { useActionState, type ReactNode } from "react";
import { useActionForm } from "@/components/ui/use-action-form";
import { emptyFormState, type FormActionState } from "@/lib/form-state";
import { keepForm } from "@/lib/save-failure";
import { cn } from "@/lib/utils";

/**
 * A form around an action that answers only by moving on: archive, discard,
 * save a note. If the call fails, the page stays, what was typed stays, and the
 * reason shows under the button instead of replacing everything with the error
 * page.
 */
export function ActionForm({ action, className, children }: { action: (form: FormData) => Promise<void>; className?: string; children: ReactNode }) {
  const [state, dispatch] = useActionState(keepForm<FormActionState>(async (_previous, form) => { await action(form); return emptyFormState; }, ({ message }) => ({ message })), emptyFormState);
  const onSubmit = useActionForm(dispatch);
  return <form action={dispatch} onSubmit={onSubmit} className={cn(className)}>
    {children}
    {state.message && <p role="alert" className="mt-2 max-w-sm text-sm leading-6 text-[var(--danger-ink)]">{state.message}</p>}
  </form>;
}
