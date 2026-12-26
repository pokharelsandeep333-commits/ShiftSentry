"use client";

import { useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { BookOpen, ChevronRight, FileText, GraduationCap, Lock, Mail, Scale } from "lucide-react";
import { LEGAL_CONTACT_EMAIL } from "@/components/legal-page";
import { HOW_TO } from "@/lib/page-guides";
import { cn } from "@/lib/utils";

/** Reading and support, then the legal pages, which otherwise only the landing's footer links. */
const HELP_LINKS = [
  [
    { label: "Guides", href: "/guides", icon: BookOpen },
    { label: "Contact support", href: `mailto:${LEGAL_CONTACT_EMAIL}`, icon: Mail },
  ],
  [
    { label: "Privacy", href: "/privacy", icon: Lock },
    { label: "Terms", href: "/terms", icon: FileText },
    { label: "Open-source licenses", href: "/open-source-licenses", icon: Scale },
  ],
] as const;

const order = (index: number) => ({ "--branch": index }) as CSSProperties;

// Radix moves focus with the pointer, so focus alone marks the row in use.
const menuItem = "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[var(--foreground)] outline-none transition-colors focus:bg-[var(--surface-subtle)]";
const menuIcon = "size-4 shrink-0 text-[var(--muted-foreground)]";

/**
 * The How to folder in the menu beside the rail. Pointing at it opens it, and so
 * does a press or the keyboard. The menu stands on its bottom edge, so opening
 * lifts this row and nothing below it moves.
 */
function HowToFolder() {
  const [open, setOpen] = useState(false);
  /** Where the row was when the pointer opened it, and when. */
  const lifted = useRef<{ at: number; from: DOMRect } | null>(null);

  function openByPointer(event: PointerEvent<HTMLElement> | MouseEvent<HTMLElement>) {
    lifted.current = { at: event.timeStamp, from: event.currentTarget.getBoundingClientRect() };
    setOpen(true);
  }

  const justLifted = (event: MouseEvent, within: number) => lifted.current !== null && event.timeStamp - lifted.current.at < within;

  function pressRow(event: MouseEvent<HTMLElement>) {
    // Keeps the menu open: Radix closes it on a press it is allowed to handle.
    event.preventDefault();
    // Pointing had opened it on the way to this press, which asked for the same.
    if (open && justLifted(event, 1000)) return;
    if (!open && event.detail > 0) return openByPointer(event);
    lifted.current = null;
    setOpen(!open);
  }

  /** A press meant for How to can land on the tutorial that has just taken its place. */
  function pressTutorial(event: MouseEvent) {
    const from = lifted.current?.from;
    const onOldPlace = from && event.clientY >= from.top && event.clientY <= from.bottom;
    if (justLifted(event, 350) || (onOldPlace && justLifted(event, 1000))) event.preventDefault();
  }

  return <DropdownMenu.Group>
    <DropdownMenu.Item
      aria-expanded={open}
      className={menuItem}
      onPointerEnter={(event) => { if (event.pointerType === "mouse" && !open) openByPointer(event); }}
      onClick={pressRow}
      onKeyDown={(event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        lifted.current = null;
        setOpen(event.key === "ArrowRight");
      }}
    >
      <GraduationCap aria-hidden="true" className={menuIcon} />How to
      <ChevronRight aria-hidden="true" className="help-chevron ml-auto size-4 text-[var(--muted-foreground)]" data-open={open} />
    </DropdownMenu.Item>
    <div className="help-folder" data-open={open}>
      <div className="help-branches pl-5">
        {HOW_TO.map(({ topic, label }, index) => <div key={topic} role="none" className="help-branch pl-4" style={order(index)}>
          <DropdownMenu.Item asChild disabled={!open} onClick={pressTutorial}>
            <Link href={`/how-to/${topic}`} prefetch={false} className={cn(menuItem, "px-2.5")}>{label}</Link>
          </DropdownMenu.Item>
        </div>)}
      </div>
    </div>
  </DropdownMenu.Group>;
}

/** What the rail's Help button opens. The tutorials need an account, so the demo has none. */
export function HelpMenuContent({ isDemo }: { isDemo: boolean }) {
  // The box Radix places has no height: the card stands on it and grows upward,
  // with no new measuring while the folder opens.
  return <DropdownMenu.Content side="right" align="end" sideOffset={14} collisionPadding={8} className="menu-pop relative z-50 h-0 w-64 outline-none">
    <div className="absolute inset-x-0 bottom-0 max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-2xl shadow-black/15">
      {!isDemo && <HowToFolder />}
      {HELP_LINKS.map((links, index) => <DropdownMenu.Group key={links[0].href}>
        {index > 0 && <DropdownMenu.Separator className="mx-3 my-1.5 h-px bg-[var(--border)]" />}
        {links.map((link) => <DropdownMenu.Item key={link.href} asChild>
          <a href={link.href} className={menuItem}><link.icon aria-hidden="true" className={menuIcon} />{link.label}</a>
        </DropdownMenu.Item>)}
      </DropdownMenu.Group>)}
    </div>
  </DropdownMenu.Content>;
}

const drawerItem = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-[var(--muted-foreground)] outline-none hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]";

/** The same list at the foot of the phone drawer, where a tap opens the folder. */
export function DrawerHelp({ isDemo, onNavigate }: { isDemo: boolean; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  return <nav aria-label="Help" className="mt-auto pt-4"><div className="border-t pt-3">
    {!isDemo && <>
      <button type="button" aria-expanded={open} aria-controls="drawer-how-to" onClick={() => setOpen(!open)} className={drawerItem}>
        <GraduationCap aria-hidden="true" className="size-4" />How to
        <ChevronRight aria-hidden="true" className="help-chevron ml-auto size-4" data-open={open} />
      </button>
      <div id="drawer-how-to" className="help-folder" data-open={open}>
        <div className="help-branches pl-5">
          {HOW_TO.map(({ topic, label }, index) => <div key={topic} className="help-branch pl-4" style={order(index)}>
            <Link href={`/how-to/${topic}`} prefetch={false} onClick={onNavigate} className={cn(drawerItem, "px-2.5")}>{label}</Link>
          </div>)}
        </div>
      </div>
    </>}
    {HELP_LINKS.map((links, index) => <div key={links[0].href} className={cn(index > 0 && "mt-1.5 border-t pt-1.5")}>
      {links.map((link) => <a key={link.href} href={link.href} onClick={onNavigate} className={drawerItem}><link.icon aria-hidden="true" className="size-4" />{link.label}</a>)}
    </div>)}
  </div></nav>;
}
