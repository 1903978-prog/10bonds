"use client";

import { lazy } from "react";
import type { FinderLang } from "@/lib/finderText";

// Same finder, drawn on the server as before, but its code is a separate script file that the page asks for only when the finder is
// actually drawn. Behind the landing page (the usual first visit) it stays out of the page's first download.
// React.lazy without a Suspense wrapper (the way next/dynamic does it), but WITHOUT next/dynamic's extra <link rel="preload"> tags:
// those carry no security nonce, so the site's content security policy reported them as violations. Here the browser loads the chunk
// itself, with the nonce. A wrapper boundary is left out on purpose: React would stream this large block in after the rest of the page.
const Finder = lazy(() => import("@/components/Finder"));

export default function FinderSsr({ lang = "en", heading = true }: { lang?: FinderLang; heading?: boolean }) {
  return <Finder lang={lang} heading={heading} />;
}
