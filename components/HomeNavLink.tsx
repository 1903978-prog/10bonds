"use client";

import { usePathname } from "next/navigation";
import NavLink from "@/components/NavLink";
import { LOCALES, T } from "@/lib/seo/locales";

/** "Home" in the header: the landing page (10bonds.com) in the language of the page being read; for a signed-in visitor always the finder with the bond list (Livio, 07 Dec 2026). */
export default function HomeNavLink({ signedIn = false }: { signedIn?: boolean }) {
  const pathname = usePathname() ?? "/";
  const l = LOCALES.find((x) => pathname === `/${x}` || pathname.startsWith(`/${x}/`)) ?? null;
  return (
    <NavLink href={signedIn ? "/?intro=0" : `${l ? `/${l}` : "/"}?intro=1`} match={() => false} testId="nav-home">
      {l ? T[l].home : "Home"}
    </NavLink>
  );
}
