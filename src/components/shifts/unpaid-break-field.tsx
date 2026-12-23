import { UNPAID_BREAK_CHOICES, unpaidBreakLabel } from "@/lib/unpaid-break";

/**
 * How long this shift's unpaid break is. Hours, pay and weekly limits count the
 * rest. Controlled in the shift form (`onChange`), which fills in the job's
 * usual one; on its own on the page of a shift that follows Google Calendar.
 */
export function UnpaidBreakField({ value, onChange, error }: { value: number; onChange?: (minutes: number) => void; error?: string }) {
  return <fieldset className="shift-break" aria-describedby={error ? "shift-break-error" : undefined}>
    <legend>Unpaid break</legend>
    <div className="shift-break-options">
      {UNPAID_BREAK_CHOICES.map((minutes) => <label key={minutes}>
        <input type="radio" name="unpaidBreak" value={minutes} {...(onChange ? { checked: value === minutes, onChange: () => onChange(minutes) } : { defaultChecked: value === minutes })} className="sr-only" />
        <span>{minutes ? unpaidBreakLabel(minutes) : "None"}</span>
      </label>)}
    </div>
    {error && <p id="shift-break-error" role="alert" className="shift-break-error">{error}</p>}
  </fieldset>;
}
