"use client";

import { useEffect, useState } from "react";

type Mode = "light" | "dark" | "system";

export function applyTheme(mode: Mode) {
  const root = document.documentElement;
  const dark =
    mode === "dark" ||
    (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);
  localStorage.setItem("theme", mode);
}

export function ThemeToggle({ compact }: { compact?: boolean }) {
  const [mode, setMode] = useState<Mode>("system");

  useEffect(() => {
    const saved = (localStorage.getItem("theme") as Mode | null) ?? "system";
    setMode(saved);
  }, []);

  function next() {
    const order: Mode[] = ["light", "dark", "system"];
    const i = order.indexOf(mode);
    const m = order[(i + 1) % order.length]!;
    setMode(m);
    applyTheme(m);
  }

  const label = mode === "light" ? "Sáng" : mode === "dark" ? "Tối" : "Theo máy";
  const icon = mode === "light" ? "☀" : mode === "dark" ? "☾" : "◐";

  return (
    <button
      onClick={next}
      title={`Giao diện: ${label}`}
      aria-label={`Giao diện: ${label}. Bấm để đổi.`}
      className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink"
    >
      <span aria-hidden="true">{icon}</span>
      {compact ? null : <span className="text-xs">{label}</span>}
    </button>
  );
}

/** Script chạy trước hydrate để tránh nháy màu. */
export const THEME_SCRIPT = `(function(){try{var m=localStorage.getItem('theme')||'system';var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;
