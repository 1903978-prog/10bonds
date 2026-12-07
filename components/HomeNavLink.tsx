"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { loadMe } from "@/lib/me";
import NavLink from "@/components/NavLink";
import { LOCALES, T } from "@/lib/seo/locales";

/** "Home" in the header: opens the landing page (10bonds.com), or the finder with the bond list when signed in (Livio, 07 Dec 2026), in the language of the page being read. */
export default function HomeNavLink() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { loadMe().then((m) => setSignedIn(!!m)).catch(() => {}); }, []);
  const pathname = usePathname() ?? "/";
  const l = LOCALES.find((x) => pathname === `/${x}` || pathname.startsWith(`/${x}/`)) ?? null;
  return (
    <NavLink href={`${l ? `/${l}` : "/"}?intro=${signedIn ? 0 : 1}`} match={() => false} testId="nav-home">
      {l ? T[l].home : "Home"}
    </NavLink>
  );
}
