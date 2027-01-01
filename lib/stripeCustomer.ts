// One Stripe customer per account, even when the buy button is clicked twice (or several tabs, or two machines, start a checkout at once).
// Before: every parallel request found "no customer yet" and made its own, so 8 quick clicks made 8 Stripe customers.
// Now: (1) parallel requests of one account on this machine share one creation; (2) inside that guarded part the stored customer is read
// again from the database (the user object of the request may be older than another request's result); (3) the write returns the winner,
// and the winner's id is the one used, so a loser never uses its own orphan.
// (4) the creation carries a Stripe idempotency key, so two machines creating in the same instant receive the same customer.
// Limit: two unpaid checkout sessions can still exist for one account when requests overlap only partly.
import { idempotencyKey } from "./stripeKeys";

/** The one way to create a customer: same parameters and key from every caller. */
export function newCustomerRequest(user: { id: number; email: string }) {
  const params = { email: user.email, metadata: { user_id: user.id, app: "10bonds" } };
  return ["POST", "/customers", params, { idempotencyKey: idempotencyKey(`customer-create-${user.id}`, params) }] as const;
}
const inFlight = new Map<number, Promise<string>>();

export type CustomerDeps = {
  /** Fresh read of the stored customer id. */
  stored: (userId: number) => Promise<string | null>;
  create: (user: { id: number; email: string }) => Promise<string>;
  /** Stores the id if none is stored yet and returns the id that is stored afterwards (the winner). */
  claim: (userId: number, customerId: string) => Promise<string>;
};

export function customerForUser(user: { id: number; email: string; stripeCustomerId: string | null }, deps: CustomerDeps): Promise<string> {
  if (user.stripeCustomerId) return Promise.resolve(user.stripeCustomerId);
  const running = inFlight.get(user.id);
  if (running) return running;
  const made = (async () => {
    const existing = await deps.stored(user.id);
    if (existing) return existing;
    const id = await deps.create(user);
    return deps.claim(user.id, id);
  })().finally(() => inFlight.delete(user.id));
  inFlight.set(user.id, made);
  return made;
}
