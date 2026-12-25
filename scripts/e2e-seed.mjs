// Fake accounts for the local role checks (scripts/e2e-roles.mjs). LOCAL ONLY: a throwaway Postgres, Stripe TEST stand-in, no e-mail.
// Refuses to run unless the database host is 127.0.0.1/localhost and the Stripe key is a test key.
import { createHash, createHmac } from "node:crypto";
import postgres from "postgres";

export const BASE = process.env.BASE ?? "http://127.0.0.1:3311";
export const DB = process.env.ACCOUNTS_DATABASE_URL ?? "postgres://postgres@localhost:5433/t10b";
export const SECRET = process.env.SESSION_SECRET ?? "localtestsecret_localtestsecret_1234";
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(DB)) throw new Error("Refusing to run: the database is not local.");
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(BASE)) throw new Error("Refusing to run: the site is not local.");
export const PASSWORD = "password123";
export const ADMIN_EMAIL = "boss@e2e.local";

const hmac = (s) => createHmac("sha256", SECRET).update(s).digest("base64url");
export const sessionCookie = (id) => { const b = `${id}.${Date.now() + 30 * 86400_000}`; return `${b}.${hmac(b)}`; };
export const mfaCookie = (id) => { const b = `${id}.${Date.now() + 30 * 86400_000}`; return `${b}.${hmac(`mfa:${b}`)}`; };

let ipN = 0;
const freshIp = () => `10.${(Date.now() >> 8) % 250}.${Math.floor(++ipN / 250) % 250}.${ipN % 250}`;
/** Solve the sign-up robot check (find a nonce so sha256(challenge:nonce) starts with `difficulty` zeros). */
async function solve() {
  const c = await (await fetch(BASE + "/api/auth/challenge")).json();
  for (let n = 0; ; n++) if (createHash("sha256").update(`${c.challenge}:${n}`).digest("hex").startsWith("0".repeat(c.difficulty))) return { challenge: c.challenge, nonce: String(n) };
}
export async function signUp(email, extra = {}) {
  const r = await fetch(BASE + "/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json", "fly-client-ip": freshIp() },
    body: JSON.stringify({ email, password: PASSWORD, acceptTerms: true, ...(await solve()), ...extra }) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
export const sqlc = () => postgres(DB, { max: 2, onnotice: () => {} });

/** Creates (or finds) the seven personas. Returns { name: { id, email, cookie } }. Safe to run twice. */
export async function seedPersonas() {
  const sql = sqlc();
  const want = { free: "free@e2e.local", plus: "plus@e2e.local", premium: "premium@e2e.local", pro: "pro@e2e.local", admin: ADMIN_EMAIL };
  for (const e of Object.values(want)) {
    const [row] = await sql`select id from app.users where email = ${e}`.catch(() => []);
    if (!row) { const r = await signUp(e); if (r.status !== 200) throw new Error(`sign-up ${e}: ${r.status} ${JSON.stringify(r.body)}`); }
  }
  const out = {};
  for (const [k, e] of Object.entries(want)) {
    const [u] = await sql`select id from app.users where email = ${e}`;
    out[k] = { id: Number(u.id), email: e };
  }
  await sql`update app.users set email_verified_at = now() where email = any(${Object.values(want)})`;
  await sql`update app.users set premium_until = null, stripe_customer_id = null, subscription_status = null, sessions_valid_after = null where id = any(${Object.values(out).map((u) => u.id)})`; // earlier runs may have left a trial or a sign-out
  await sql`update app.users set plan = 'free' where id = ${out.free.id}`;
  await sql`update app.users set plan = 'plus' where id = ${out.plus.id}`;
  await sql`update app.users set plan = 'premium' where id = ${out.premium.id}`;
  await sql`update app.users set plan = 'pro' where id = ${out.pro.id}`;
  // The app creates this table the first time the Pro page is used; same definition here so the seed does not depend on that.
  await sql`create table if not exists app.pro_access (user_id bigint primary key references app.users(id) on delete cascade, firm text not null, role text not null, country text not null,
    regulator text not null, licence text not null, website text, declaration_version text not null, status text not null default 'pending' check (status in ('pending','approved','rejected')),
    requested_at timestamptz not null default now(), decided_at timestamptz)`;
  await sql`insert into app.pro_access (user_id, firm, role, country, regulator, licence, declaration_version, status, decided_at)
            values (${out.pro.id}, 'Test Advisers', 'Adviser', 'Italy', 'CONSOB', 'TEST-1', 'test', 'approved', now())
            on conflict (user_id) do update set status = 'approved'`;
  await sql`update app.users set totp_enabled_at = coalesce(totp_enabled_at, now()) where id = ${out.admin.id}`; // "2FA state ok" needs the 2FA mark + the browser cookie
  await sql.end();
  for (const [k, p] of Object.entries(out)) p.cookie = `tb_session=${sessionCookie(p.id)}`;
  out.admin.cookie += `; tb_mfa=${mfaCookie(out.admin.id)}`;
  out.adminAsUser = { ...out.admin, cookie: out.admin.cookie + "; tb_as_user=1" };
  out.admin2faNeeded = { ...out.admin, cookie: `tb_session=${sessionCookie(out.admin.id)}` }; // password done, code not entered in this browser
  out.visitor = { id: 0, email: "", cookie: "" };
  return out;
}
