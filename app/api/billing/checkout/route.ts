import { NextResponse } from "next/server";
import { claimStripeCustomer, storedStripeCustomer } from "@/lib/accounts";
import { currentUser } from "@/lib/currentUser";
import { siteUrl } from "@/lib/email";
import { allow } from "@/lib/rateLimit";
import { serialByKey } from "@/lib/serialByKey";
import { customerForUser } from "@/lib/stripeCustomer";
import { idempotencyKey, planCheckout } from "@/lib/stripeIdempotency";
import { isInterval, isPaidPlan } from "@/lib/plans";
import { proStatus } from "@/lib/pro";
import { activePromo } from "@/lib/promoServer";
import { ensureStripePrices, ensurePromoCoupon, priceKey, stripe, stripeConfigured } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!stripeConfigured()) return NextResponse.json({ error: "Paid plans open very soon." }, { status: 503 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please create a free account or sign in first." }, { status: 401 });
  // The owner already has every plan for free and is never charged.
  if (user.isAdmin) return NextResponse.json({ error: "Your admin account already has every plan, free of charge." }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const plan = b?.plan;
  const interval = b?.interval ?? "month";
  if (!isPaidPlan(plan) || !isInterval(interval)) return NextResponse.json({ error: "Unknown plan." }, { status: 400 });
  // Pro is for approved professionals only.
  if (plan === "pro" && !user.isAdmin && (await proStatus(user).catch(() => "none")) !== "approved")
    return NextResponse.json({ error: "The Pro plan is for approved professionals. Please request access first." }, { status: 403 });
  // EU consumers: a digital service that starts at once needs this express request (Directive 2011/83/EU, art. 16(m)).
  if (b?.startNow !== true) return NextResponse.json({ error: "Please tick the box to start your plan straight away." }, { status: 400 });
  if (!allow(`checkout:${user.id}`, 10)) return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  // Someone who already pays changes plan in the portal, so nobody ends up with two subscriptions.
  if (user.subscription && ["active", "trialing", "past_due"].includes(user.subscription.status))
    return NextResponse.json({ error: "You already have a subscription. Change plan on your profile page." }, { status: 409 });
  try {
    const { prices } = await ensureStripePrices();
    // One customer per account, also when the button is clicked twice at once (lib/stripeCustomer.ts).
    const customer = await customerForUser(user, {
      create: async (u) => {
        const params = { email: u.email, metadata: { user_id: u.id, app: "10bonds" } };
        // Two servers creating the customer at the same moment get the same Stripe customer (lib/stripeIdempotency.ts).
        return (await stripe("POST", "/customers", params, { idempotencyKey: idempotencyKey(`customer:${u.id}`, params) })).id as string;
      },
      stored: storedStripeCustomer,
      claim: claimStripeCustomer,
    });
    // During the promo the discount is applied by Stripe itself (first period only); promo codes cannot be combined with it.
    const promo = interval === "month" ? await activePromo() : null;
    let coupon: string | null = null;
    if (promo) {
      try {
        coupon = await ensurePromoCoupon(promo.percent, promo.endsAt, "Halloween 2026 promo");
      } catch (e) {
        // The visitor was shown the promo price: never charge the full price instead. Stop and say so.
        console.error("[checkout] promo coupon failed:", (e as Error).message);
        return NextResponse.json({ error: "The launch offer could not be applied right now, so nothing was charged. Please try again in a few minutes." }, { status: 502 });
      }
    }
    // One payable checkout per account: one at a time, ask Stripe (the webhook may not be stored yet), close older open ones.
    const session = await serialByKey(`checkout:${user.id}`, async () => {
      // Close first, look for a subscription second: a payment finishing in between is then still seen.
      const open = await stripe("GET", "/checkout/sessions", { customer, status: "open", limit: 100 });
      const params = {
        mode: "subscription",
        customer,
        client_reference_id: String(user.id),
        line_items: [{ price: prices[priceKey(plan, interval)], quantity: 1 }],
        subscription_data: { metadata: { user_id: user.id, plan, interval, start_now_requested: "yes" } },
        metadata: { user_id: user.id, plan },
        ...(coupon ? { discounts: [{ coupon }] } : { allow_promotion_codes: true }),
        billing_address_collection: "auto",
        // Plain card payment (Livio, 07 Dec 2026): no Stripe Link. Apple Pay / Google Pay are wallets of the card type and are switched in the Stripe Dashboard, not per session.
        payment_method_types: ["card"],
        wallet_options: { link: { display: "never" } },
        // Always charge in EUR: no local-currency conversion (and no conversion fee) at checkout.
        currency: "eur",
        adaptive_pricing: { enabled: false },
        // Business customers can add their VAT number, so the invoice is made out to the firm.
        ...(plan === "pro" ? { tax_id_collection: { enabled: true }, customer_update: { name: "auto", address: "auto" } } : {}),
        success_url: `${siteUrl()}/pricing?paid=1`,
        cancel_url: `${siteUrl()}/pricing?cancelled=1`,
      };
      // The same click made on another server in the same minute gets the same page, not a second one (lib/stripeIdempotency.ts).
      const key = idempotencyKey(`checkout:${user.id}`, params, Date.now(), 60_000);
      const { reuse, expire } = planCheckout(open.data as { id: string; url?: string; metadata?: Record<string, string> }[], key);
      let expireError: unknown;
      for (const o of expire) await stripe("POST", `/checkout/sessions/${o.id}/expire`).catch((e) => { expireError = e; });
      const subs = await stripe("GET", "/subscriptions", { customer, status: "all", limit: 100 });
      if ((subs.data as { status: string }[]).some((x) => ["active", "trialing", "past_due"].includes(x.status))) return null;
      if (expireError) throw expireError; // an older page may still be payable: do not open another
      if (reuse) return reuse;
      return stripe("POST", "/checkout/sessions", { ...params, metadata: { ...params.metadata, idem: key } }, { idempotencyKey: key });
    });
    if (!session) return NextResponse.json({ error: "You already have a subscription. Change plan on your profile page." }, { status: 409 });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error("[checkout] failed:", (e as Error).message, (e as { code?: string }).code ?? "");
    return NextResponse.json({ error: "Payment could not be started. Please try again later." }, { status: 502 });
  }
}
