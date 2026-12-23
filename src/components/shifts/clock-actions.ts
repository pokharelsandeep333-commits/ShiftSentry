import { startShiftTimer, stopShiftTimer } from "@/app/actions/work";
import { emptyTimerState, type TimerActionState } from "@/lib/form-state";
import { createLocalPreference } from "@/lib/local-preference";
import { keepForm, type SaveFailure } from "@/lib/save-failure";

/**
 * Clocking in and out from the browser, shared by the Overview's clock card
 * (shift-clock.tsx) and the phone's plus sheet (quick-add.tsx), so both say the
 * same thing when an answer never comes back. The clock runs on the server, so
 * a start or stop that never arrived has lost nothing.
 */
const lostClock = ({ message }: SaveFailure, form: FormData): TimerActionState => ({ ...emptyTimerState, message, about: form.get("startedAt")?.toString() ?? null });
export const startClock = keepForm(startShiftTimer, lostClock);
export const stopClock = keepForm(stopShiftTimer, lostClock);

/**
 * The job last clocked into here, per device: the clock card starts on it. Only
 * an id, so a job that was archived or deleted since is simply not found and
 * the card falls back.
 */
export const clockJobPreference = createLocalPreference<string | null>("shiftsentry:clock-job", null, (value) => (typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value) ? value : null));
