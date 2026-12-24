/**
 * How to put ShiftSentry on the home screen. The browser owns installing, and
 * only some offer pages a way to ask, so this says where to find it. Hidden
 * once the app is open as an app.
 */
export function InstallNote() {
  return <div className="grid gap-1 sm:col-span-2 [@media(display-mode:standalone)]:hidden">
    <p className="text-sm font-semibold">Install as an app</p>
    <p className="text-[13px] leading-5 text-[var(--muted-foreground)]">On a phone, open your browser&apos;s menu (the Share button in Safari) and choose <span className="font-semibold text-[var(--foreground)]">Add to Home Screen</span>. On a computer, use the install icon in the address bar. On Android and Windows, hold or right-click the icon for Clock in and Add shift.</p>
  </div>;
}
