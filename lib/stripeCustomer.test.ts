import { describe, expect, it } from "vitest";
import { customerForUser } from "./stripeCustomer";

const user = (id: number, stripeCustomerId: string | null = null) => ({ id, email: `u${id}@x.test`, stripeCustomerId });

describe("customerForUser", () => {
  it("makes one customer for many parallel requests of the same account", async () => {
    let made = 0;
    const saved: string[] = [];
    const deps = { create: async () => { made++; await new Promise((r) => setTimeout(r, 20)); return `cus_${made}`; }, save: async (_: number, c: string) => { saved.push(c); } };
    const ids = await Promise.all(Array.from({ length: 8 }, () => customerForUser(user(1), deps)));
    expect(made).toBe(1);
    expect(new Set(ids)).toEqual(new Set(["cus_1"]));
    expect(saved).toEqual(["cus_1"]);
  });
  it("keeps accounts apart", async () => {
    let made = 0;
    const deps = { create: async () => `cus_${++made}`, save: async () => {} };
    const [a, b] = await Promise.all([customerForUser(user(1), deps), customerForUser(user(2), deps)]);
    expect(a).not.toBe(b);
    expect(made).toBe(2);
  });
  it("uses the stored customer without calling Stripe", async () => {
    const deps = { create: async () => { throw new Error("must not be called"); }, save: async () => {} };
    expect(await customerForUser(user(3, "cus_old"), deps)).toBe("cus_old");
  });
  it("a failed creation can be retried (nothing stays stuck)", async () => {
    let n = 0;
    const deps = { create: async () => { if (++n === 1) throw new Error("stripe down"); return "cus_ok"; }, save: async () => {} };
    await expect(customerForUser(user(4), deps)).rejects.toThrow("stripe down");
    expect(await customerForUser(user(4), deps)).toBe("cus_ok");
  });
});
