"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import LangSwitch from "@/components/LangSwitch";
import { LABEL as CALC_LABEL } from "@/components/CalculatorNavLink";
import { LOCALES, pathOf, T } from "@/lib/seo/locales";

const TUTORIAL = { en: "Tutorial", it: "Tutorial", fr: "Tutoriel", de: "Tutorial" } as const;
const MENU_LABEL = { en: "Menu", it: "Menu", fr: "Menu", de: "Menü" } as const;

/** Phones only (under 640 px): one menu button that holds Knowledge, Return calculator, Plans and the language choice, so the header fits at 360 px.
 *  Home, search, Sign in and Sign up stay in the header. Wider screens keep the full header (this button is hidden there). */
export default function MobileMenu() {
  const pathname = usePathname() ?? "/";
  const l = LOCALES.find((x) => pathname === `/${x}` || pathname.startsWith(`/${x}/`)) ?? null;
  const lang = l ?? "en";
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // The page's tips tour (the "?" icon of wider screens) is reached from this menu on phones.
  const [tips, setTips] = useState(false);
  useEffect(() => {
    const check = () => setTips(document.documentElement.hasAttribute("data-tips-available"));
    check();
    const mo = new MutationObserver(check);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tips-available"] });
    return () => mo.disconnect();
  }, [pathname]);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("touchstart", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const items = [
    { href: l ? pathOf(l, "knowledge") : "/knowledge", label: l ? T[l].knowledge : "Knowledge", id: "m-knowledge" },
    { href: l ? pathOf(l, "tools") : "/knowledge/bond-yield-calculator", label: CALC_LABEL[lang], id: "m-calculator" },
    { href: "/pricing", label: l ? T[l].plans : "Plans", id: "m-plans" },
  ];
  return (
    <div ref={box} className="relative sm:hidden">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-menu" aria-label={MENU_LABEL[lang]} data-testid="nav-menu" className="flex h-8 w-8 items-center justify-center rounded-full text-ink hover:bg-ink/5">
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">{open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}</svg>
      </button>
      {open && (
        <div id="mobile-menu" className="fixed right-2 top-[58px] z-30 w-56 rounded-lg border border-line bg-white p-2 text-[15px] shadow-lg" data-testid="mobile-menu">
          <ul>
            {items.map((i) => (
              <li key={i.id}><Link href={i.href} data-testid={i.id} className="block rounded-md px-3 py-2.5 text-ink hover:bg-line/40">{i.label}</Link></li>
            ))}
            {tips && <li><button type="button" data-testid="m-tutorial" onClick={() => { setOpen(false); window.dispatchEvent(new Event("tb:tutorial")); }} className="block w-full rounded-md px-3 py-2.5 text-left text-ink hover:bg-line/40">{TUTORIAL[lang]}</button></li>}
          </ul>
          <div className="mt-1 border-t border-line px-3 pb-1 pt-2.5"><LangSwitch inline /></div>
        </div>
      )}
    </div>
  );
}
