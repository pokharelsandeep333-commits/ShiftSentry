"use client";

import * as React from "react";

type Theme = "light" | "dark";

type ThemeContextValue = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
};

const STORAGE_KEY = "theme";
/** The colour theme (src/lib/accent.ts), named here so this file, on every page, does not bring the whole list along. */
const ACCENT_KEY = "shiftsentry:accent";
const THEME_CHANGE_EVENT = "shiftsentry-theme-change";
const ThemeContext = React.createContext<ThemeContextValue | null>(null);

/** The choice made here while the browser keeps nothing for this site. */
let unsaved: Theme | null = null;

/**
 * Light unless the viewer has explicitly chosen dark.
 *
 * Deliberately not `prefers-color-scheme`: the choice is stored per device and a
 * system preference would override a deliberate pick every time the OS switched
 * at sunset. Someone who wants dark taps the toggle once.
 */
function storedTheme(): Theme {
  if (typeof window === "undefined") return "light";

  if (unsaved) return unsaved;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

function subscribeToThemeChanges(notify: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === STORAGE_KEY) notify();
  }

  window.addEventListener("storage", onStorage);
  window.addEventListener(THEME_CHANGE_EVENT, notify);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, notify);
  };
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = React.useSyncExternalStore<Theme>(subscribeToThemeChanges, storedTheme, (): Theme => "light");

  React.useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Another tab chose another colour theme.
  React.useEffect(() => {
    function follow(event: StorageEvent) {
      if (event.key !== ACCENT_KEY) return;
      const accent = /^"([a-z]+)"$/.exec(event.newValue ?? "")?.[1];
      if (accent && accent !== "blue") document.documentElement.dataset.accent = accent;
      else delete document.documentElement.dataset.accent;
    }
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, []);

  const setTheme = React.useCallback((nextTheme: Theme) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, nextTheme);
      unsaved = null;
    } catch {
      unsaved = nextTheme;
    }
    applyTheme(nextTheme);
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }, []);

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = React.useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider.");
  return context;
}
