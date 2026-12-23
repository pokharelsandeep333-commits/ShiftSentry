"use client";

import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Copy, MoreHorizontal, Pencil, Trash2, Undo2 } from "lucide-react";
import { useShiftDeletion } from "@/components/shifts/shift-deletion";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";

type ShiftRowActionsProps = {
  shiftId: string;
  editHref: string;
  /** Absent when the shift's job is archived, which cannot take new shifts. */
  duplicateHref?: string;
  /** The shift comes from a repeating Google event, so deleting can stop the whole series. */
  repeating?: boolean;
};

const menuItemClass = "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-[var(--foreground)] outline-none transition-colors hover:bg-[var(--primary-soft)] focus:bg-[var(--primary-soft)]";
/** The same shape for Delete, which is a button (see below), in the danger colour. */
const deleteClass = "h-auto min-h-0 w-full justify-start gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold leading-5 text-[var(--danger)] hover:bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] hover:text-[var(--danger)] sm:h-auto sm:min-h-0";

/** Closing the menu leaves focus nowhere, so the button that takes its place picks it up. */
function takeFocus(button: HTMLButtonElement | null) {
  if (button && (!document.activeElement || document.activeElement === document.body)) button.focus({ preventScroll: true });
}

/**
 * One action menu on every row; destructive actions retain their confirmation.
 * A deleted row stays where it is, faded (`data-deleted`, shifts.css), with
 * Undo in the menu's place, until the delete is sent and the list comes back
 * without it: the week's totals count it until then.
 */
export function ShiftRowActions({ shiftId, editHref, duplicateHref, repeating = false }: ShiftRowActionsProps) {
  const { states, remove, undo } = useShiftDeletion();
  const deleting = states.get(shiftId);
  if (deleting) return <span data-deleted className="block size-9 max-sm:size-11">
    {deleting === "held" && <button ref={takeFocus} type="button" aria-label="Undo delete" title="Undo" onClick={() => undo(shiftId)} className="shift-icon-button"><Undo2 className="size-4" /></button>}
  </span>;

  const deleteForm = <form action={(form: FormData) => remove({ id: shiftId, series: form.get("scope") === "series" })}>
    {repeating
      ? <ConfirmSubmit label="Delete" className={deleteClass} icon={<Trash2 className="size-4" aria-hidden="true" />} confirmLabel="Delete this repeating shift?" detail="It comes from a repeating Google Calendar event. Deleting only this one leaves the other weeks syncing." confirmActionLabel="Delete only this shift" alternative={{ label: "Delete all upcoming and stop syncing", name: "scope", value: "series" }} />
      : <ConfirmSubmit label="Delete" className={deleteClass} icon={<Trash2 className="size-4" aria-hidden="true" />} confirmLabel="Delete shift?" />}
  </form>;

  return <>
    <div>
      {/* Non-modal for the reason account-menu.tsx gives: the scroll lock
          pads <body> for a scrollbar that never goes away. */}
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <button type="button" aria-label="Shift actions" className="shift-icon-button">
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={8} className="shift-row-menu z-50 w-52 rounded-2xl border border-[color-mix(in_srgb,var(--primary)_20%,var(--border))] bg-[var(--card)]/96 p-1.5 shadow-2xl shadow-black/15 backdrop-blur-2xl outline-none menu-pop">
            <DropdownMenu.Item asChild>
              <Link href={editHref} className={menuItemClass}><Pencil className="size-4 text-[var(--primary)]" />Edit</Link>
            </DropdownMenu.Item>
            {duplicateHref && <DropdownMenu.Item asChild>
              <Link href={duplicateHref} className={menuItemClass}><Copy className="size-4 text-[var(--primary)]" />Duplicate</Link>
            </DropdownMenu.Item>}
            <DropdownMenu.Separator className="my-1 h-px bg-[var(--border)]" />
            {/* Deliberately not a DropdownMenu.Item: ConfirmSubmit opens a
                confirmation dialog rather than acting, so it has to survive a
                click that would otherwise select the item and close the menu out
                from under the question. */}
            {deleteForm}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  </>;
}
