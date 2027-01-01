/** One row of `public_bonds`, the table the bond copy (lm-op-model) writes weekly, on Mondays (the one stale rule is lib/staleRule.ts). */
export type PublicBond = {
  isin: string;
  name: string;
  issuer: string | null;
  country: string | null; // issuer country as resolved by lib/classify.ts (null = not classified)
  countrySource?: string | null; // feed | feed-legacy | isin-prefix (lib/classify.ts)
  feedSector?: string | null; // issuer_sector from the copy, one of the twelve sectors; the issuer-group table wins when it has the issuer
  currency: string;
  coupon: number | null;
  maturity: string | null; // YYYY-MM-DD
  ratingSp: string | null;
  ratingMoodys: string | null;
  ratingFitch: string | null;
  ratingResolved: string | null;
  lrScore?: number | null; // 10bonds.com rating (LRfinal) 0..100, higher = safer; null until the copy carries it
  grossYtm: number | null; // percent, e.g. 4.12
  modifiedDuration: number | null; // years
  ytmAsOf: string | null;
  /** Date of the price quote itself, when the data copy has one. Without it the yield is a published figure dated by ytmAsOf. */
  priceAsOf?: string | null;
  minInvestment?: number | null; // smallest amount that can be bought, in the bond's currency; null = unknown
  // Real prices, once the nightly copy carries them (docs/handover/price-history.md); undefined until then.
  cleanPrice?: number | null; // per 100 nominal
  high52w?: number | null;
  low52w?: number | null; // data supplier values: shown to the admin only, never to customers (data supplier rights)
  // Bond terms, once the nightly copy carries them (docs/handover/bond-details.md); null or undefined = not in the data.
  couponType?: string | null; // "fixed" | "zero" | "floating" | "step" | "inflation", or the copy's own word
  seniority?: string | null; // e.g. "Senior unsecured", "Senior preferred", as the copy writes it
  issueDate?: string | null; // YYYY-MM-DD
  callable?: boolean | null;
  creditGrade?: string | null; // effective grade from the stored credit analysis (app.bond_credit_analysis), SNP ranking included; decides portfolio eligibility, never shown as an agency rating
};

// visitor = not signed in; free = signed-in free account.
export type Tier = "visitor" | "free" | "plus" | "premium";

export type RankedBond = PublicBond & {
  rank: number;
  ratingNotch: number | null;
  score: number;
};
