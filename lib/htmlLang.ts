// The <html lang> rule, shared by the server (app/layout.tsx) and the browser (components/HtmlLang.tsx): an /it, /fr or
// /de path names its own language; a page without a prefix follows the menu choice (tb_lang cookie); English otherwise.
export function htmlLang(path: string, chosen?: string): string {
  return /^\/(it|fr|de)(\/|$)/.exec(path)?.[1] ?? (chosen === "it" || chosen === "fr" || chosen === "de" ? chosen : "en");
}
