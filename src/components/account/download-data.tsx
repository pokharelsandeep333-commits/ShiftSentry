"use client";

import { useState } from "react";
import { Button, PendingLabel } from "@/components/ui/button";

const NOT_NOW = "The download didn't start. Check your connection and try again.";

/**
 * Fetches the export and saves it as a file, so a refusal ("Too many
 * downloads") is a line under the button and not a page of its own.
 */
export function DownloadData() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function download() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/account/export", { cache: "no-store" });
      if (!response.ok) {
        const refusal = await response.json().catch(() => null) as { message?: string } | null;
        setMessage(refusal?.message ?? NOT_NOW);
        return;
      }
      const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "shiftsentry-account.json";
      const address = URL.createObjectURL(await response.blob());
      const link = Object.assign(document.createElement("a"), { href: address, download: name });
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(address), 60_000);
    } catch {
      setMessage(NOT_NOW);
    } finally {
      setPending(false);
    }
  }

  return <div>
    <Button type="button" onClick={download} disabled={pending}><PendingLabel pending={pending} label="Download account data" pendingLabel="Preparing…" /></Button>
    <p role="alert" className="text-sm leading-6 text-[var(--danger-ink)] not-empty:mt-3">{message}</p>
  </div>;
}
