import { createLocalPreference } from "./local-preference";

const STORAGE_KEY = "shiftsentry:dismissed-announcement";

/** The id of the announcement this device dismissed. A new announcement has a new id, so it shows again. */
export const dismissedAnnouncement = createLocalPreference<string | null>(STORAGE_KEY, null, (parsed) => (typeof parsed === "string" ? parsed : null));

/**
 * The page bootstrap's step for it, as a constant script fragment: the id goes
 * on <html> before the first paint, where the banner's own style compares it.
 */
export const ANNOUNCEMENT_BOOTSTRAP = `
  var d = JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)}));
  if (typeof d === 'string') document.documentElement.dataset.dismissedAnnouncement = d;
`;

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Hides the banner of announcement `id` on a page whose bootstrap found it dismissed. */
export function dismissedAnnouncementCss(id: string) {
  return UUID.test(id) ? `[data-dismissed-announcement="${id}"] [data-announcement]{display:none}` : "";
}
