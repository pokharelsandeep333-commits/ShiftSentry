"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import styles from "@/components/jobs/job-settings.module.css";
import { GOOGLE_KEYWORD_MAX_LENGTH } from "@/lib/shift-match";

const split = (text: string) => text.split(",").map((word) => word.trim()).filter(Boolean);
const join = (words: string[]) => words.join(", ");

/** The list with the typed words added, each once whatever its capitals. */
export function withWords(value: string, typed: string) {
  const words = split(value);
  for (const word of split(typed)) if (!words.some((known) => known.toLowerCase() === word.toLowerCase())) words.push(word);
  return join(words);
}

/**
 * Title keywords as chips. `value` is the comma-separated list that is saved.
 * Enter, a comma or leaving the box makes a chip of what was typed; Backspace
 * in an empty field takes the last one off. `onLeave` is called with the final
 * list when the focus leaves the whole box, not when it moves between chips.
 */
export function KeywordChips({ id, value, onChange, onLeave, placeholder, invalid, describedBy }: { id: string; value: string; onChange: (value: string) => void; onLeave: (value: string) => void; placeholder: string; invalid: boolean; describedBy: string }) {
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const words = split(value);

  function add(typed: string) {
    const next = withWords(value, typed);
    setDraft("");
    if (next !== value) onChange(next);
    return next;
  }

  function remove(word: string) {
    onChange(join(words.filter((other) => other !== word)));
    // The button that had the focus is going, and leaving the box is what saves.
    input.current?.focus({ preventScroll: true });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && draft.trim()) { event.preventDefault(); add(draft); }
    if (event.key === "Backspace" && !draft && words.length) { event.preventDefault(); remove(words[words.length - 1]); }
  }

  return <div
    className={styles.words}
    data-invalid={invalid || undefined}
    onMouseDown={(event) => { if (event.target === event.currentTarget) { event.preventDefault(); input.current?.focus(); } }}
    onBlur={(event) => {
      // Handled here: the form's own blur would save half a list.
      event.stopPropagation();
      if (!event.currentTarget.contains(event.relatedTarget)) onLeave(add(draft));
    }}
  >
    {words.map((word) => <span key={word} className={styles.word}>
      <span className="min-w-0 truncate">{word}</span>
      <button type="button" aria-label={`Remove ${word}`} onClick={() => remove(word)} className="grid h-11 w-9 shrink-0 place-items-center rounded-lg opacity-70 outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--primary)] sm:h-7 sm:w-7"><X className="size-3.5" aria-hidden="true" /></button>
    </span>)}
    <input
      ref={input}
      id={id}
      value={draft}
      onChange={(event) => { const text = event.target.value; if (text.includes(",")) add(text); else setDraft(text); }}
      onKeyDown={onKeyDown}
      maxLength={GOOGLE_KEYWORD_MAX_LENGTH}
      autoComplete="off"
      placeholder={words.length ? "Add another" : placeholder}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
    />
  </div>;
}
