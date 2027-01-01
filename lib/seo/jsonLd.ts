import { SITE_URL } from "./crawl";

// Structured data (schema.org) builders for bond pages, kept pure so a test can check what is, and is not, published.
// Rules: only public facts that the page shows; never an agency rating, price, 52-week range, the 10BONDS score or any admin-only field
// (data supplier rights, and the score is not a rating); no claim about regulatory status.

type BondFacts = { isin: string; coupon: number | null; maturity: string | null; currency: string };
export type BondLdText = { bond: string; maturity: string; currency: string };

/** schema.org FinancialProduct for one bond page. Takes the facts it may use, not the whole bond, so nothing else can leak in. */
export function bondProductLd(b: BondFacts, o: { name: string; description: string; url: string; issuer: string; text: BondLdText; dataDate?: string | null }) {
  return {
    "@context": "https://schema.org",
    "@type": "FinancialProduct",
    name: `${o.name} ${o.text.bond}`,
    alternateName: b.isin,
    identifier: { "@type": "PropertyValue", propertyID: "ISIN", value: b.isin },
    category: o.text.bond,
    description: o.description,
    url: o.url,
    provider: { "@type": "Organization", name: o.issuer },
    ...(b.coupon !== null ? { interestRate: { "@type": "QuantitativeValue", value: b.coupon, unitText: "PERCENT" } } : {}),
    ...(b.maturity ? { additionalProperty: [{ "@type": "PropertyValue", name: o.text.maturity, value: b.maturity }, { "@type": "PropertyValue", name: o.text.currency, value: b.currency }] } : {}),
  };
}

/** schema.org WebPage around the bond page: the language, the site it belongs to and the date of the data (dateModified is a WebPage property, not a FinancialProduct one). */
export function bondWebPageLd(o: { name: string; url: string; inLanguage: string; dataDate?: string | null }) {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: o.name,
    url: o.url,
    inLanguage: o.inLanguage,
    isPartOf: { "@type": "WebSite", name: "10BONDS", url: SITE_URL },
    ...(o.dataDate && /^\d{4}-\d{2}-\d{2}/.test(o.dataDate) ? { dateModified: o.dataDate.slice(0, 10) } : {}),
  };
}
