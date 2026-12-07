import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/currentUser";
import { stripe, stripeConfigured, stripeMode } from "@/lib/stripe";
import { EXPECTED_ACCOUNT, summarise, type AccountSummary } from "@/lib/stripeAccountCheck";

export const metadata: Metadata = { title: "Stripe account · Admin · 10BONDS", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Read-only: one GET /v1/account with the server's own key. Shows the account, never the key. */
export default async function AdminStripeAccount() {
  const user = await currentUser();
  if (!user) redirect("/login?next=%2Fadmin%2Fstripe-account");
  if (user?.adminState && user.adminState !== "ok") redirect("/admin");
  if (!user?.isAdmin) notFound();
  let s: AccountSummary | null = null;
  let error = "";
  if (!stripeConfigured()) error = "Stripe is not configured on this server.";
  else {
    try { s = summarise(await stripe("GET", "/account")); } catch (e) {
      // Never Stripe's own message: for a rejected key it quotes part of the key.
      const st = e as { status?: number; code?: string | null };
      error = `Stripe did not answer the account request (status ${st.status ?? "unknown"}${st.code ? `, ${st.code}` : ""}).`;
    }
  }
  const rows: [string, string][] = s ? [
    ["Stripe account ID", s.id],
    ["Business / display name", s.name || "(none set)"],
    ["Key mode (livemode)", stripeMode()],
    ["charges_enabled", String(s.chargesEnabled)],
    ["payouts_enabled", String(s.payoutsEnabled)],
    ["details_submitted", String(s.detailsSubmitted)],
    ["Outstanding requirements", s.requirements.length ? s.requirements.join(", ") : "none"],
    ["Card payments capability", s.cardPayments],
    [`Matches ${EXPECTED_ACCOUNT}`, s.matchesExpected ? "YES" : "NO"],
  ] : [];
  return (
    <main className="mx-auto max-w-2xl px-4 py-8" data-testid="stripe-account">
      <h1 className="text-xl font-semibold">Stripe account behind production</h1>
      <p className="mt-1 text-sm text-mute">Read only. One request to Stripe with the server&apos;s own key; the key is never shown.</p>
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {s && (
        <dl className="mt-4 divide-y divide-line rounded-xl border border-line text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-4 py-2"><dt className="text-mute">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
          ))}
        </dl>
      )}
    </main>
  );
}
