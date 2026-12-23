import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Brand } from "@/components/brand";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

/**
 * The plain card that `/forgot-password` and `/reset-password` sit on, in the
 * same look as `/account-disabled`. Deliberately not the tinted glass, which
 * belongs to the landing and `/login` alone.
 */
export function AuthCard({ icon: Icon, title, description, children }: { icon: LucideIcon; title: string; description: ReactNode; children: ReactNode }) {
  // `grid-cols-1` keeps the card inside a phone: without it the column grows
  // to fit a long email address in the description.
  return <main className="grid min-h-screen grid-cols-1 place-items-center bg-[radial-gradient(circle_at_top,color-mix(in_srgb,var(--primary)_14%,transparent),transparent_32rem),var(--background)] p-4">
    <Card className="w-full max-w-md">
      <CardHeader>
        <Brand className="mb-5" />
        <span className="mb-2 grid size-12 place-items-center rounded-2xl bg-[var(--primary-soft)]"><Icon aria-hidden="true" className="size-6 text-[var(--primary)]" /></span>
        <h1 className="font-display text-xl font-semibold">{title}</h1>
        <CardDescription className="mt-1.5 leading-6">{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  </main>;
}
