"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

// The browser bar colour follows the theme (it was always light grey). Re-applied after page changes, which can reset it.
const setBar = (dark: boolean) => document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#121214" : "#f5f5f7");

// Light / dark switch (header). Light is the default; the choice is kept in this browser only (key tb_theme) and applied before first paint by THEME_INIT in app/layout.tsx.
export default function ThemeToggle() {
  const [dark, setDark] = useState(false);
  const path = usePathname();
  useEffect(() => {
    // The 404 page is sent without the early theme script (THEME_INIT), so a visitor who chose dark mode would get a light page there: apply the saved choice here too.
    try { if (localStorage.getItem("tb_theme") === "dark") document.documentElement.classList.add("dark"); } catch { /* private mode: nothing saved */ }
    const d = document.documentElement.classList.contains("dark"); setDark(d); setBar(d);
  }, [path]);
  function flip() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    setBar(next);
    try { localStorage.setItem("tb_theme", next ? "dark" : "light"); } catch { /* private mode: the choice lasts until the page closes */ }
  }
  return (
    <button type="button" onClick={flip} data-testid="theme-toggle" aria-pressed={dark} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-mute hover:bg-black/5">
      {dark ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
      )}
    </button>
  );
}
