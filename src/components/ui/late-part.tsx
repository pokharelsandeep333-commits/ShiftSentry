"use client";

import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type LatePartProps<T> = {
  /** Fetches the part, such as `() => import("./chart").then((module) => module.default)`. */
  load: () => Promise<T>;
  /** What to say if it can't be shown, e.g. "The chart didn't load." */
  failed: string;
  /** Stands in while it loads. */
  waiting?: ReactNode;
  children: (part: T) => ReactNode;
  /** The last resort of Try again; only a test passes its own. */
  reload?: () => void;
};

type LatePartState<T> = { part: T | null; failed: boolean; trying: boolean };

/**
 * Something drawn from code that is fetched after the page: a chart library, a
 * preview. The fetch can fail with the page already open, offline or after a
 * release has replaced the file, and `next/dynamic` then throws the whole page
 * to its error screen. Here the part alone says so, with a Try again, and the
 * rest of the page goes on working. It also catches the part failing to draw.
 *
 * Try again fetches once more. A file that a release removed never comes back,
 * and a browser or bundler may remember a failed fetch, so if that fails too
 * the page is loaded afresh, unless the browser is offline: that would swap a
 * working page for an offline one.
 */
export class LatePart<T> extends Component<LatePartProps<T>, LatePartState<T>> {
  state: LatePartState<T> = { part: null, failed: false, trying: false };
  private mounted = false;

  static getDerivedStateFromError() {
    return { part: null, failed: true, trying: false };
  }

  componentDidMount() {
    this.mounted = true;
    void this.fetch();
  }

  componentWillUnmount() {
    this.mounted = false;
  }

  private async fetch() {
    try {
      const part = await this.props.load();
      if (this.mounted) this.setState({ part, failed: false, trying: false });
      return true;
    } catch {
      if (this.mounted) this.setState({ part: null, failed: true, trying: false });
      return false;
    }
  }

  retry = async () => {
    this.setState({ trying: true });
    if (await this.fetch() || !this.mounted || navigator.onLine === false) return;
    (this.props.reload ?? (() => window.location.reload()))();
  };

  render() {
    const { part, failed, trying } = this.state;
    if (failed) return <div className="grid h-full min-h-44 place-content-center justify-items-center gap-3 rounded-xl bg-[var(--surface-subtle)] p-4 text-center">
      <p role="status" className="text-sm text-[var(--muted-foreground)]">{this.props.failed}</p>
      <Button type="button" variant="outline" size="sm" disabled={trying} onClick={this.retry}>Try again</Button>
    </div>;
    return part === null ? this.props.waiting ?? null : this.props.children(part);
  }
}
