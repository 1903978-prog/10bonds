import type { Metadata } from "next";
import Link from "next/link";
import CloseButton from "@/components/CloseButton";
import { UsageStatsSetting } from "@/components/UsageStats";
import { COMPANY } from "@/lib/legal";
import { OG_IMAGES } from "@/lib/ogImage";

export const metadata: Metadata = {
  title: "Cookie policy · 10BONDS",
  description: "Which cookies 10BONDS uses, what each one is for, and how to change your cookie settings at any time.",
  alternates: { canonical: "/cookies" },
  openGraph: { images: OG_IMAGES, title: "Cookie policy · 10BONDS", description: "Which cookies 10BONDS uses, what each one is for, and how to change your cookie settings at any time.", url: "/cookies" },
};

const td = "border-t border-line px-3 py-2 align-top";
const ROWS: [string, string, string, string, string][] = [
  ["tb_session", "Cookie", "Necessary", "Keeps you signed in", "30 days or until you sign out"],
  ["tb_cookie_consent", "Local storage", "Necessary", "Remembers your cookie choice", "Until you clear it"],
  ["tb_lang", "Cookie", "Necessary (technical)", "Remembers the language you picked in the language menu; set only when you pick one", "1 year"],
  ["tb_agree", "Local storage", "Necessary", "Remembers that you have read the notice shown before the first portfolio (research tool, not investment advice), so it is not shown again", "Until you clear it"],
  ["tb_agree_id", "Local storage", "Necessary", "A random number sent with your acceptance of that notice, so the record of acceptance can be told apart from others; it holds nothing personal", "Until you clear it"],
  ["tb_resume", "Local storage", "Necessary", "Keeps your finder choices while you sign up or sign in from a result, so you return to the same list", "Used for 1 hour; removed once used, or when you clear it"],
  ["tb_no_count", "Local storage", "Necessary", "Remembers that you rejected or opposed the anonymous page count, so nothing is counted", "Until you clear it or allow the count again"],
  ["tb_vid", "Local storage", "Statistics", "A random (pseudonymous) visitor id for usage statistics, linked to your account while you are signed in; only if you allow them", "Until you clear it or withdraw consent"],
];

export default function Cookies() {
  return (
    <article className="relative mx-auto max-w-6xl rounded-lg border border-line bg-white p-7 text-[15px] leading-relaxed sm:p-10" data-testid="cookies-page">
      <CloseButton />
      <h1 className="pr-10 text-3xl font-semibold tracking-tight">Cookie policy</h1>
      <p className="mt-2 text-mute">Which cookies and similar storage 10BONDS uses, and how to change your choice.</p>
      <h2 className="mt-8 text-lg font-semibold">Categories</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5">
        <li><strong>Necessary:</strong> needed for the site to work, such as signing in. Always on; no consent is needed (ePrivacy Directive art. 5(3)).</li>
        <li><strong>Preferences:</strong> none are used today. The language cookie (tb_lang) is set only when you pick a language in the menu and only remembers that choice, so it is treated as necessary (technical).</li>
        <li><strong>Audience measurement:</strong> one anonymous count per day, page and country, with no identifier and nothing stored in your browser. It may be used without prior consent. You can oppose it at any time in Cookie settings, then nothing is counted.</li>
        <li><strong>Statistics:</strong> help us understand how the site is used. Only with your consent. Kept 13 months, without your IP address.</li>
        <li><strong>Marketing:</strong> none are used today.</li>
      </ul>
      <h2 className="mt-8 text-lg font-semibold">What we use</h2>
      <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Table (scrolls sideways on small screens)">
        <table className="w-full min-w-[560px] text-left text-sm" data-testid="cookie-table">
          <thead><tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Category</th><th className="px-3 py-2">Purpose</th><th className="px-3 py-2">Kept</th></tr></thead>
          <tbody>
            {ROWS.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className={`${td} ${i === 0 ? "font-mono text-xs" : ""}`}>{c}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
      <p className="mt-3">Stripe sets its own cookies on its payment page, to prevent fraud; see Stripe&apos;s cookie policy. We use no third-party advertising or analytics cookies.</p>
      <h2 className="mt-8 text-lg font-semibold">Change your choice</h2>
      <p className="mt-2">You can change or withdraw consent at any time: <UsageStatsSetting />. You can also delete cookies in your browser.</p>
      <p className="mt-6 text-sm text-mute">Questions: {COMPANY.privacyEmail}. More in the <Link href="/privacy" className="text-accent">privacy policy</Link>.</p>
    </article>
  );
}
