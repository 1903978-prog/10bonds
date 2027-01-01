"use client";

import dynamic from "next/dynamic";
import type { FinderLang } from "@/lib/finderText";

// Same finder, drawn on the server as before, but its code is a separate script file that the page asks for only when the finder is
// actually drawn. Behind the landing page (the usual first visit) it stays out of the page's first download.
const Finder = dynamic(() => import("@/components/Finder"));

export default function FinderSsr({ lang = "en", heading = true }: { lang?: FinderLang; heading?: boolean }) {
  return <Finder lang={lang} heading={heading} />;
}
