import { describe, expect, it } from "vitest";
import { customerForUser, type CustomerDeps } from "./stripeCustomer";

const user = (id: number, stripeCustomerId: string | null = null) => ({ id, email: `u${id}@x.test`, stripeCustomerId });
/** A tiny in-memory "database" with the same rule as the real claim: only the first write wins. */
function fake(initial: string | null = null, createDelay = 0) {
  const db = { stored: initial as string | null, made: 0 };
  const deps: CustomerDeps = {
    stored: async () => db.stored,
    create: async () => { db.made++; if (createDelay) await new Promise((r) => setTimeout(r, createDelay)); return `cus_${db.made}`; },
    claim: async (_u, id) => { if (db.stored === null) db.stored = id; return db.stored; },
  };
  return { db, deps };
}

describe("customerForUser", () => {
  it("makes one customer for many parallel requests of the same account", async () => {
    const { db, deps } = fake(null, 20);
    const ids = await Promise.all(Array.from({ length: 8 }, () => customerForUser(user(1), deps)));
    expect(db.made).toBe(1);
    expect(new Set(ids)).toEqual(new Set(["cus_1"]));
  });
  it("keeps accounts apart", async () => {
    const a = fake(), b = fake();
    const [x, y] = await Promise.all([customerForUser(user(1), a.deps), customerForUser(user(2), b.deps)]);
    expect(a.db.made + b.db.made).toBe(2);
    expect([x, y]).toEqual(["cus_1", "cus_1"]);
  });
  it("uses the customer the request already knows without calling Stripe", async () => {
    const { db, deps } = fake();
    expect(await customerForUser(user(3, "cus_old"), deps)).toBe("cus_old");
    expect(db.made).toBe(0);
  });
  it("stale read: the request's user object says 'no customer' but another request already stored one -> no second customer", async () => {
    const { db, deps } = fake("cus_stored_meanwhile");
    expect(await customerForUser(user(4, null), deps)).toBe("cus_stored_meanwhile");
    expect(db.made).toBe(0);
  });
  it("loser: another machine stores its customer first -> the checkout uses the winner, not our own orphan", async () => {
    const { db, deps } = fake(null);
    const racing: CustomerDeps = { ...deps, create: async () => { db.stored = "cus_other_machine"; db.made++; return "cus_ours"; } };
    expect(await customerForUser(user(5), racing)).toBe("cus_other_machine");
    expect(db.stored).toBe("cus_other_machine");
  });
  it("a failed creation can be retried (nothing stays stuck)", async () => {
    const { deps } = fake();
    let n = 0;
    const flaky: CustomerDeps = { ...deps, create: async () => { if (++n === 1) throw new Error("stripe down"); return "cus_ok"; } };
    await expect(customerForUser(user(6), flaky)).rejects.toThrow("stripe down");
    expect(await customerForUser(user(6), flaky)).toBe("cus_ok");
  });
});
