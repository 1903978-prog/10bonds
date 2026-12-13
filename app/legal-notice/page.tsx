import type { Metadata } from "next";
import Link from "next/link";
import { COMPANY } from "@/lib/legal";
import { LEGAL_NOTICE, legalNoticeLang } from "@/lib/legalNotice";
import { pickedLang } from "@/lib/pageLang";
import { OG_IMAGES } from "@/lib/ogImage";

const DESCRIPTION = "Legal notice of 10BONDS: operated by Square One OÜ, Estonia. Registered office, registry code, VAT number, contact and supervisory authority.";

export const metadata: Metadata = {
  title: "Legal notice · 10BONDS",
  description: DESCRIPTION,
  alternates: { canonical: "/legal-notice" },
  openGraph: { images: OG_IMAGES, title: "Legal notice · 10BONDS", description: DESCRIPTION, url: "/legal-notice" },
};

const td = "border-t border-line px-3 py-2 align-top";

/** Operator identity (owner decision, 13 Dec 2026): public data from the Estonian Business Register, from COMPANY. */
export default async function LegalNotice({ searchParams }: { searchParams: Promise<{ lang?: string | string[] }> }) {
  const lang = legalNoticeLang(await pickedLang((await searchParams).lang));
  const t = LEGAL_NOTICE[lang];
  const q = lang === "en" ? "" : `?lang=${lang}`;
  const rows: [string, React.ReactNode][] = [
    [t.operator, COMPANY.legalName],
    [t.form, t.formValue],
    [t.office, COMPANY.address],
    [t.registry, COMPANY.registryCode],
    [t.vat, COMPANY.vat],
    [t.capital, COMPANY.shareCapital],
    [t.email, <a key="e" href={`mailto:${COMPANY.privacyEmail}`} className="text-accent">{COMPANY.privacyEmail}</a>],
    [t.authority, COMPANY.authority],
  ];
  return (
    <article lang={lang} className="mx-auto max-w-6xl rounded-lg border border-line bg-white p-7 text-[15px] leading-relaxed sm:p-10" data-testid="legal-notice-page">
      <h1 className="text-3xl font-semibold tracking-tight">{t.title}</h1>
      <p className="mt-4">{t.intro}</p>
      <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={t.title}>
        <table className="w-full min-w-[480px] text-left text-sm" data-testid="legal-notice-table">
          <tbody>
            {rows.map(([k, v]) => <tr key={k}><th scope="row" className={`${td} w-1/3 font-medium`}>{k}</th><td className={td}>{v}</td></tr>)}
          </tbody>
        </table>
      </div>
      <h2 className="mt-8 text-lg font-semibold">{t.infoTitle}</h2>
      <p className="mt-2">{t.info}</p>
      <p className="mt-8 text-sm">
        <Link href="/privacy" className="text-accent">{t.privacy}</Link> · <Link href="/terms" className="text-accent">{t.terms}</Link> · <Link href={`/disclaimer${q}`} className="text-accent">{t.disclaimer}</Link>
      </p>
    </article>
  );
}
