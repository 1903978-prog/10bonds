import { NextResponse } from "next/server";
import { nightGuard } from "@/lib/nightGuard";
import { applySubscription } from "@/lib/accounts";
import { ensureStripeSetup, readSubscription, stripe, stripeConfigured, verifySignature } from "@/lib/stripe";

export const dynamic = "force-dynamic";

type StripeWebhookEvent = { type: string; data?: { object?: { subscription?: string; id?: string } } };

function isStripeWebhookEvent(value: unknown): value is StripeWebhookEvent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const type = Reflect.get(value, "type");
  return typeof type === "string" && type.length > 0;
}

/** Stripe tells us about payments here. Only signed messages are acted on; the plan follows the subscription. */
export async function POST(req: Request) {
  const closed = nightGuard(); // 00:00-08:00 Bangkok: 503 + Retry-After before any database work
  if (closed) return closed;
  if (!stripeConfigured()) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const payload = await req.text();
  let secret: string;
  try {
    secret = (await ensureStripeSetup()).webhookSecret;
  } catch (e) {
    console.error("[webhook] setup failed:", (e as Error).message);
    return NextResponse.json({ error: "setup" }, { status: 500 });
  }
  if (!verifySignature(payload, req.headers.get("stripe-signature"), secret)) return NextResponse.json({ error: "bad signature" }, { status: 400 });
  // A signed but malformed delivery must not crash the route with an uncaught
  // exception. Stripe sends JSON; malformed input is a terminal client error.
  let event: StripeWebhookEvent;
  try {
    const parsed: unknown = JSON.parse(payload);
    if (!isStripeWebhookEvent(parsed)) return NextResponse.json({ error: "invalid payload" }, { status: 400 });
    event = parsed;
  } catch {
    return NextResponse.json({ error: "invalid payload" }, { status: 400 });
  }
  try {
    let sub: unknown = null;
    if (event.type === "checkout.session.completed" && event.data?.object?.subscription) {
      // Read the subscription itself, so the stored plan is what Stripe holds now.
      sub = await stripe("GET", `/subscriptions/${event.data.object.subscription}`);
    } else if (String(event.type).startsWith("customer.subscription.")) {
      // Never trust the event payload as state: a late, older event would overwrite a newer plan.
      // Re-read the subscription from Stripe; if that fails the 500 below makes Stripe retry.
      const id = event.data?.object?.id;
      if (!id) console.warn("[webhook] subscription event without an id:", event.type);
      if (id) sub = await stripe("GET", `/subscriptions/${id}`);
    }
    if (sub) {
      const s = readSubscription(sub);
      const userId = await applySubscription(s);
      console.log(`[webhook] ${event.type}: ${s.status} -> plan ${s.plan} for user ${userId ?? "none"}`);
    }
    return NextResponse.json({ received: true });
  } catch (e) {
    console.error("[webhook] failed:", event.type, (e as Error).message);
    // Stripe retries on 5xx, so a passing hiccup heals by itself.
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
