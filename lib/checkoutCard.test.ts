import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Checkout takes a plain card: no Stripe Link (Livio, 07 Dec 2026).
describe("billing checkout payment methods", () => {
  const src = readFileSync(join(__dirname, "..", "app/api/billing/checkout/route.ts"), "utf8");
  it("keeps one payable checkout per account", () => {
    expect(src).toContain("serialByKey(`checkout:${user.id}`");
    expect(src).toContain("/expire");
  });
  it("allows card only and hides Link", () => {
    expect(src).toContain('payment_method_types: ["card"]');
    expect(src).toMatch(/wallet_options: \{ link: \{ display: "never" \} \}/);
  });
});
