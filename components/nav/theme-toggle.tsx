"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "@/components/ui/icon";

type Mode = "light" | "dark" | "system";

export function applyTheme(mode: Mode) {
  const root = document.documentElement;
  const dark =
    mode === "dark" ||
    (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);
  localStorage.setItem("theme", mode);
}

const ICON: Record<Mode, IconName> = { light: "sun", dark: "moon", system: "monitor" };
const NAME: Record<Mode, string> = { light: "Sáng", dark: "Tối", system: "Theo máy" };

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

  return (
    <button
      onClick={next}
      title={`Giao diện: ${NAME[mode]}`}
      aria-label={`Giao diện: ${NAME[mode]}. Bấm để đổi.`}
      className={cn(
        "inline-flex items-center gap-2 rounded-[var(--radius-field)] text-muted",
        "transition-colors hover:bg-surface-2 hover:text-ink",
        // 44px trên điện thoại, 36px từ md trở lên.
        compact ? "h-11 w-11 justify-center md:h-9 md:w-9" : "h-11 px-2.5 md:h-9",
      )}
    >
      <Icon name={ICON[mode]} size={18} />
      {compact ? null : <span className="text-xs">{NAME[mode]}</span>}
    </button>
  );
}

/** Script chạy trước hydrate để tránh nháy màu. */
export const THEME_SCRIPT = `(function(){try{var m=localStorage.getItem('theme')||'system';var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;
