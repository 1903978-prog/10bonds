/** Read-only summary of the Stripe account the production key belongs to (Livio, 07 Dec 2026). Only these fields are ever shown: no key, no keys' digits. */
export const EXPECTED_ACCOUNT = "acct_1URvjCHHJpP9EOZs";

export type AccountSummary = {
  id: string;
  name: string;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  requirements: string[];
  cardPayments: string;
  matchesExpected: boolean;
};

type StripeAccount = {
  id?: string;
  business_profile?: { name?: string | null };
  settings?: { dashboard?: { display_name?: string | null } };
  charges_enabled?: boolean;
  payouts_enabled?: boolean;
  details_submitted?: boolean;
  requirements?: { currently_due?: string[]; past_due?: string[]; eventually_due?: string[] };
  capabilities?: { card_payments?: string };
};

export function summarise(a: StripeAccount, expected = EXPECTED_ACCOUNT): AccountSummary {
  const id = String(a.id ?? "");
  const due = [...(a.requirements?.currently_due ?? []), ...(a.requirements?.past_due ?? []), ...(a.requirements?.eventually_due ?? [])];
  return {
    id,
    name: String(a.business_profile?.name ?? a.settings?.dashboard?.display_name ?? ""),
    chargesEnabled: a.charges_enabled === true,
    payoutsEnabled: a.payouts_enabled === true,
    detailsSubmitted: a.details_submitted === true,
    requirements: [...new Set(due)],
    cardPayments: String(a.capabilities?.card_payments ?? "not reported"),
    matchesExpected: id === expected,
  };
}
