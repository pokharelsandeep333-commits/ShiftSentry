import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** On or off, for a setting that takes effect at once: a native checkbox drawn as a switch (`.switch` in globals.css). */
export function Switch({ className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "role">) {
  return <input type="checkbox" role="switch" className={cn("switch", className)} {...props} />;
}
