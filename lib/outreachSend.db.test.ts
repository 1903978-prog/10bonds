import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// One press, one e-mail (10B-W0101-22). The mail sender is mocked: nothing leaves the machine. Needs a disposable Postgres.
const url = process.env.TEST_ACCOUNTS_DATABASE_URL;
const send = vi.hoisted(() => vi.fn());
vi.mock("./email", async (o) => ({ ...(await o<typeof import("./email")>()), sendEmail: send }));

describe.skipIf(!url)("outreach send is sent at most once", () => {
  let sql: Awaited<ReturnType<typeof import("./accounts").accountsSql>>;
  let outreach: typeof import("./outreach");
  const slow = (result: string) => send.mockImplementation(() => new Promise((ok) => setTimeout(() => ok(result), 50)));
  const row = async () => (await sql`select status, sent_at from app.outreach where email = 'info@w22.test'`)[0];
  let id = 0;

  beforeAll(async () => {
    const { default: postgres } = await import("postgres");
    const admin = postgres(url!, { onnotice: () => {} });
    await admin`create schema if not exists app`;
    await admin.end();
    process.env.ACCOUNTS_DATABASE_URL = url;
    process.env.OUTREACH_REPLY_TO = "replies@w22.test";
    sql = await (await import("./accounts")).accountsSql();
    outreach = await import("./outreach");
    await outreach.outreachTableReady();
  }, 60_000);

  beforeEach(async () => {
    send.mockReset();
    await sql`delete from app.outreach where email = 'info@w22.test'`;
    await outreach.addDrafts([{ firm: "W22", city: null, country: "FR", email: "info@w22.test", sourceUrl: "https://w22.test" }], "test");
    id = Number((await sql`select id from app.outreach where email = 'info@w22.test'`)[0].id);
  });

  it("two concurrent presses send exactly once", async () => {
    slow("sent");
    const r = await Promise.all([outreach.sendOne(id), outreach.sendOne(id)]);
    expect(r.sort()).toEqual(["not-draft", "sent"]);
    expect(send).toHaveBeenCalledTimes(1);
    expect((await row()).status).toBe("sent");
    expect(await outreach.sendOne(id)).toBe("not-draft");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("releases the claim after a failed or unconfigured send, so it can be retried", async () => {
    slow("failed");
    expect(await outreach.sendOne(id)).toBe("failed");
    expect(await row()).toMatchObject({ status: "failed", sent_at: null });
    slow("not-configured");
    expect(await outreach.sendOne(id)).toBe("not-configured");
    expect(await row()).toMatchObject({ status: "failed", sent_at: null });
    slow("sent");
    expect(await outreach.sendOne(id)).toBe("sent");
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("keeps 'do not contact' pressed while the e-mail was going out", async () => {
    send.mockImplementation(async () => { await outreach.setStatus(id, "optout"); return "sent"; });
    expect(await outreach.sendOne(id)).toBe("sent");
    expect((await row()).status).toBe("optout");
  });

  it("retries a claim left behind by a crashed send only after 10 minutes", async () => {
    slow("sent");
    await sql`update app.outreach set sent_at = now() where id = ${id}`;
    expect(await outreach.sendOne(id)).toBe("not-draft");
    await sql`update app.outreach set sent_at = now() - interval '11 minutes' where id = ${id}`;
    expect(await outreach.sendOne(id)).toBe("sent");
    expect(send).toHaveBeenCalledTimes(1);
  });
});
