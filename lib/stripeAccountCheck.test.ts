import { describe, expect, it } from "vitest";
import { EXPECTED_ACCOUNT, summarise } from "./stripeAccountCheck";

describe("summarise", () => {
  it("shows only the asked fields and compares the account id", () => {
    const s = summarise({ id: EXPECTED_ACCOUNT, business_profile: { name: "bigbonds" }, charges_enabled: false, payouts_enabled: false, details_submitted: false, requirements: { currently_due: ["business_type", "external_account"], past_due: ["business_type"] }, capabilities: { card_payments: "inactive" }, secret: "x" } as Parameters<typeof summarise>[0]);
    expect(s).toEqual({ id: EXPECTED_ACCOUNT, name: "bigbonds", chargesEnabled: false, payoutsEnabled: false, detailsSubmitted: false, requirements: ["business_type", "external_account"], cardPayments: "inactive", matchesExpected: true });
  });
  it("flags a different account", () => {
    expect(summarise({ id: "acct_other" }).matchesExpected).toBe(false);
  });
});
