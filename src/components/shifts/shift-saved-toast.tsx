import { SavedToast } from "@/components/saved-toast";
import { SHIFT_SAVED_FLAGS, shiftSavedMessage } from "@/lib/shift-log";

/** For every page the shift form goes back to (`returnTarget`): what the save there did, said once. */
export function ShiftSavedToast({ params, stay }: { params: Record<string, string | string[] | undefined>; stay?: boolean }) {
  const message = shiftSavedMessage(params);
  return message ? <SavedToast message={message} clearParams={SHIFT_SAVED_FLAGS} stay={stay} /> : null;
}
