"use client";

import type { ReactNode, Ref } from "react";
import { Moon, Sun } from "lucide-react";
import { Brand } from "@/components/brand";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import styles from "./setup.module.css";

function ThemeButton() {
  const { theme, setTheme } = useTheme();
  const dark = theme === "dark";
  return <Button type="button" variant="ghost" size="icon" className="ml-auto rounded-full" onClick={() => setTheme(dark ? "light" : "dark")} aria-label="Toggle color theme">{dark ? <Sun className="size-4.5" /> : <Moon className="size-4.5" />}</Button>;
}

/** The screen of the agreement and of the setup after it: a question on the left, the week it fills in on the right. */
export function SetupFrame({ stage, scrollRef, children }: { stage: ReactNode; scrollRef?: Ref<HTMLDivElement>; children: ReactNode }) {
  return <div className={styles.screen} data-one-screen>
    <header className={styles.top}>
      <Brand size="compact" />
      <ThemeButton />
    </header>
    <main className={styles.split}>
      <div ref={scrollRef} className={styles.left}>{children}</div>
      {stage}
    </main>
  </div>;
}
