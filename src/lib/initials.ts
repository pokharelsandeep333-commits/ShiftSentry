/**
 * First and last initials of the display name ("Sandeep Pokharel" is SP), or
 * the one initial of a single name. Without a name, the email's first letter.
 * Array.from, so a letter outside the BMP is never split in half.
 */
export function accountInitials(name: string | null | undefined, email: string) {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const first = (word: string | undefined) => (word ? Array.from(word)[0] ?? "" : "");
  if (words.length === 0) return first(email.trim()).toUpperCase();
  return (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : "")).toUpperCase();
}
