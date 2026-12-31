import type { PublicBond } from "./types";
import { cleanIssuer } from "./issuer";

/**
 * One key per issuer: bond terms, seat, legal form, case and punctuation do not make a different issuer.
 * Same function as `issuerKey` in lib/ranking.ts, kept here so the issuer classifier does not have to import the ranking (which imports the
 * loss model, which imports the classifier: a circle). lib/issuerKey.test.ts holds the two together until ranking.ts re-exports this one.
 */
export function issuerKey(b: Pick<PublicBond, "issuer" | "isin">): string {
  const name = cleanIssuer(b.issuer);
  if (!name) return `isin:${b.isin}`;
  return name
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(s\.?\s?a|ag|se|n\.?v|b\.?v|plc|s\.p\.a|spa|gmbh|ltd|inc|oyj|asa|ab)\b\.?/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim() || `isin:${b.isin}`;
}
