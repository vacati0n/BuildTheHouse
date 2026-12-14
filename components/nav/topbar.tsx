"use client";

import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";

export function TopBar({ projectName, readOnly }: { projectName: string; readOnly?: boolean }) {
  return (
    <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-bg/90 px-4 backdrop-blur md:hidden">
      <Link href="/" className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent text-xs font-semibold text-accent-ink"
        >
          N
        </span>
        <span className="truncate text-sm font-semibold">{projectName}</span>
      </Link>
      <div className="ml-auto flex items-center gap-1">
        {readOnly ? (
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">Chỉ xem</span>
        ) : null}
        <ThemeToggle compact />
      </div>
    </header>
  );
}
