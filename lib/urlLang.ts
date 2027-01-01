export type UrlLang = "en" | "it" | "fr" | "de";

/** The language of the page itself: /it, /fr and /de pages (and all their sub-pages) are in that language whatever the menu cookie says. Null on pages without a language prefix. */
export function urlLang(path: string | null | undefined): UrlLang | null {
  const m = /^\/(it|fr|de)(\/|$)/.exec(path ?? "");
  return m ? (m[1] as UrlLang) : null;
}
