"use client";

import { Suspense, use, useTransition } from "react";
import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { LogOut, Settings } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { ProfileAvatar } from "@/components/profile-avatar";
import { accountInitials } from "@/lib/initials";
import { cn } from "@/lib/utils";

/** The photo version streams in; until it does, the initials show. */
function StreamedAvatar({ photo, initials }: { photo: Promise<string | null>; initials: string }) {
  return <ProfileAvatar version={use(photo)} initials={initials} className="size-full text-[13px]" />;
}

/** `outside` is the public pages, which have no other way to Settings and hand over a photo already read. */
export function AccountMenu({ email = "", name, photo, outside = false }: { email?: string; name?: string | null; photo?: Promise<string | null> | string | null; outside?: boolean }) {
  const initial = accountInitials(name, email);
  const accountLabel = email || "Account";
  const [isSigningOut, startSignOut] = useTransition();

  function handleSignOut() {
    startSignOut(async () => {
      await signOut();
      // A full load, so no signed-in page stays in the client router cache.
      window.location.replace("/");
    });
  }

  // Non-modal: a modal menu locks body scroll through react-remove-scroll,
  // which pads <body> by the scrollbar's width to cover the track it expects
  // to have removed. globals.css keeps that track permanently, so the padding
  // only ever shoved the page 15px left for as long as the menu was open.
  return <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger asChild>
      <button type="button" aria-label={`Open account menu, ${initial}`} className="grid size-11 shrink-0 place-items-center rounded-full transition-[filter,box-shadow] duration-200 hover:brightness-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] data-[state=open]:shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--primary)] md:size-9">
        {typeof photo === "object" && photo
          ? <Suspense fallback={<ProfileAvatar version={null} initials={initial} className="size-full text-[13px]" />}><StreamedAvatar photo={photo} initials={initial} /></Suspense>
          : <ProfileAvatar version={photo ?? null} initials={initial} className="size-full text-[13px]" />}
      </button>
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content side="bottom" align="end" sideOffset={10} className="z-50 w-64 rounded-2xl border border-[color-mix(in_srgb,var(--primary)_20%,var(--border))] bg-[var(--card)]/96 p-1.5 shadow-2xl shadow-black/15 backdrop-blur-2xl outline-none menu-pop">
        <DropdownMenu.Label className="px-3 py-2.5">
          <p className="text-sm font-medium text-[var(--muted-foreground)]">{email ? "Signed in as" : "Account"}</p>
          <p className="mt-1 truncate text-sm font-semibold text-[var(--foreground)]">{accountLabel}</p>
        </DropdownMenu.Label>
        <DropdownMenu.Separator className="my-1 h-px bg-[var(--border)]" />
        {/* Below lg there is no sidebar, and the tab bar has no room for Settings. */}
        <DropdownMenu.Item asChild className={cn("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none transition-colors hover:bg-[var(--surface-subtle)] focus:bg-[var(--surface-subtle)]", !outside && "lg:hidden")}>
          <Link href="/settings"><Settings className="size-4 text-[var(--muted-foreground)]" />Settings</Link>
        </DropdownMenu.Item>
        <DropdownMenu.Item disabled={isSigningOut} onSelect={handleSignOut} className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-[var(--danger)] outline-none transition-colors hover:bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] focus:bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] data-[disabled]:cursor-wait data-[disabled]:opacity-60">
          <LogOut className="size-4" />{isSigningOut ? "Logging out…" : "Log out"}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>;
}
