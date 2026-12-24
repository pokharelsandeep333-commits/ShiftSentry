/**
 * The panes of the Settings window, in sidebar order, with the group each sits
 * in (a rule divides groups). The ids are the hashes other pages link to
 * (`/settings#google-calendar` from the calendar, `#week` from the dashboard's
 * first-run card, `#break-periods` from the week card), which open that pane,
 * so renaming one means finding its links too.
 *
 * A plain module rather than part of the nav component: the page is a server
 * component, and a value exported from a "use client" file reaches it only as a
 * client reference, not as the array.
 */
export const SETTINGS_SECTIONS = [
  { id: "profile", label: "Profile", summary: "Photo, name and email", group: 0 },
  { id: "week", label: "Week and limit", summary: "Weekly limit, first day and time zone", group: 0 },
  { id: "break-periods", label: "Break periods", summary: "Dates with their own weekly limit", group: 0 },
  { id: "google-calendar", label: "Google Calendar", summary: "Connection and calendar access", group: 1 },
  { id: "date-time", label: "Date and time", summary: "Date format, clock and hours", group: 1 },
  { id: "dashboard", label: "Dashboard", summary: "Visible cards and their order on Overview", group: 1 },
  { id: "appearance", label: "Appearance", summary: "Theme and accent color", group: 1 },
  { id: "password", label: "Password", summary: "Change the password you sign in with", group: 2 },
  { id: "account", label: "Account and privacy", summary: "Data, agreements, and account deletion", group: 2 },
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]["id"];
