// One Stripe customer per account, even when the buy button is clicked twice (or several tabs start a checkout at once).
// Before: every parallel request found "no customer yet" and made its own, so 8 quick clicks made 8 Stripe customers and
// 7 checkout pages that pointed at customers the account did not keep. Now parallel requests of one account share one creation.
const inFlight = new Map<number, Promise<string>>();

export type CustomerDeps = {
  create: (user: { id: number; email: string }) => Promise<string>;
  save: (userId: number, customerId: string) => Promise<void>;
};

export function customerForUser(user: { id: number; email: string; stripeCustomerId: string | null }, deps: CustomerDeps): Promise<string> {
  if (user.stripeCustomerId) return Promise.resolve(user.stripeCustomerId);
  const running = inFlight.get(user.id);
  if (running) return running;
  const made = (async () => {
    const id = await deps.create(user);
    await deps.save(user.id, id);
    return id;
  })().finally(() => inFlight.delete(user.id));
  inFlight.set(user.id, made);
  return made;
}
