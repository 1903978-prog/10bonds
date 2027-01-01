// The sitemap's lastmod for pages whose text lives in the code (01 Jan 2027): the day that text last changed, never "now".
// lib/seo/staticLastmod.test.ts holds a hash of the listed files; when one changes it fails and prints the new hash, so the
// date is moved together with the text. Pages whose content also comes from the database (/, /pricing,
// /ranking-methodology) are left without a date: a code date would not be truthful for them.

type Entry = { date: string; files: string[]; hash: string };

export const STATIC_LASTMOD: Record<string, Entry> = {
  "/widget": { date: "2026-12-19", files: ["app/widget/page.tsx", "lib/seo/widget.ts"], hash: "91a80539dd28f1ec" },
  "/disclaimer": { date: "2026-12-19", files: ["app/disclaimer/page.tsx", "lib/disclaimer.ts"], hash: "919aa486e690b631" },
  "/selection-methodology": { date: "2026-12-31", files: ["app/selection-methodology/page.tsx", "lib/selectionMethod.ts"], hash: "54ac00cb27162421" },
  "/how-we-calculate": { date: "2026-12-31", files: ["app/how-we-calculate/page.tsx"], hash: "4c4dde56e48b0495" },
  "/terms": { date: "2026-12-31", files: ["app/terms/page.tsx", "components/TermsText.tsx", "lib/terms.ts"], hash: "2f2d674ad522c6f9" },
  "/privacy": { date: "2026-12-30", files: ["app/privacy/page.tsx", "lib/legal.ts"], hash: "b31766e8ba47095d" },
  "/cookies": { date: "2026-12-19", files: ["app/cookies/page.tsx", "lib/legal.ts"], hash: "04031fc45e190e98" },
  "/legal-notice": { date: "2026-12-13", files: ["app/legal-notice/page.tsx", "lib/legalNotice.ts", "lib/legal.ts"], hash: "dd03c6be241fa22e" },
  "/about": { date: "2026-12-19", files: ["app/about/page.tsx", "lib/legal.ts"], hash: "13c04163b1a4542c" },
};

export const staticLastmod = (path: string): string | undefined => STATIC_LASTMOD[path]?.date;
