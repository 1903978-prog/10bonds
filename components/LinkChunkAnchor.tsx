import Link from "next/link";

/** Draws nothing visible. Put it in a page that has no `next/link` of its own.
 *  Why: when a page's own code never uses Link, Next hands the shared Link code the chunk list of the home page, so /login, /signup, the 404 page and others
 *  downloaded the home page's finder code (about 280 KB more JavaScript, measured 31 Dec 2026). With one Link used in the page itself, only the page's own chunks load.
 *  The link is hidden, not focusable and not read aloud, so layout, tab order and light/dark pixels do not change. */
export default function LinkChunkAnchor() {
  return <Link href="/" hidden aria-hidden="true" tabIndex={-1} prefetch={false} />;
}
