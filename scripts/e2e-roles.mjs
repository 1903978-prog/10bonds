// Role, form and double-click checks against a LOCAL copy of the site (Worker C, 25 Dec 2026).
// Needs: the site on :3311 (production build, ALLOW_SAMPLE_DATA=1, ADMIN_EMAILS=boss@e2e.local, SESSION_SECRET set), a throwaway Postgres on localhost,
// the Stripe stand-in `node scripts/stripe-mock.mjs` on :3312 (STRIPE_SECRET_KEY=sk_test_local, STRIPE_API_BASE=http://127.0.0.1:3312).
// Run: node scripts/e2e-roles.mjs   (SHOTS=/some/dir for screenshots). Never touches production, real payments or real e-mail (seed refuses non-local hosts).
import { chromium } from "playwright-core";
import { seedPersonas, BASE, sqlc, signUp, PASSWORD } from "./e2e-seed.mjs";

const MOCK = "http://127.0.0.1:3312", KEY = { Authorization: "Bearer sk_test_local" };
const SHOTS = process.env.SHOTS ?? "/tmp";
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const personas = await seedPersonas();
const sql = sqlc();
const get = (path, who, init = {}) => fetch(BASE + path, { redirect: "manual", ...init, headers: { cookie: personas[who].cookie, "fly-client-ip": "9.9.9.9", ...(init.headers ?? {}) } });
const post = (path, who, body) => get(path, who, { method: "POST", body: JSON.stringify(body ?? {}), headers: { "content-type": "application/json", origin: BASE } });
const REFUSED = [401, 402, 403, 404];
const refusedOrRedirect = (s) => REFUSED.includes(s) || (s >= 300 && s < 400);

// ---- A. Who may open what (HTTP, every role) ----
const NOT_ADMIN = ["visitor", "free", "plus", "premium", "pro", "adminAsUser"];
const adminGet = ["/api/admin/users", "/api/admin/codes", "/api/admin/data", "/api/admin/features", "/api/admin/funnel", "/api/admin/pro", "/api/admin/email-log",
  "/api/admin/visitors", "/api/admin/discount-codes", "/api/admin/weekly-email", "/api/admin/seo", "/api/admin/brokers", "/api/admin/promo",
  "/api/bonds/card", "/bond-card", "/admin", "/admin/pro", "/admin/funnel", "/admin/features", "/admin/visitors", "/admin/bond-data", "/admin/seo", "/admin/stripe-account"];
for (const path of adminGet) {
  const bad = [];
  for (const who of [...NOT_ADMIN, "admin2faNeeded"]) {
    const r = await get(path, who);
    const text = r.status === 200 ? await r.text() : "";
    // The 2FA step of /admin itself is the one 200 an unfinished admin may see; it must not carry admin data.
    const leak = r.status === 200 && !(path === "/admin" && who === "admin2faNeeded" && !/data-testid="admin-stats"/.test(text));
    if (!refusedOrRedirect(r.status) && leak) bad.push(`${who}:${r.status}`);
  }
  ok(bad.length === 0, `${path}: refused for every non-admin role${bad.length ? " (OPEN FOR " + bad.join(", ") + ")" : ""}`);
  const a = await get(path, "admin");
  ok(a.status === 200 || (a.status >= 300 && a.status < 400) || a.status === 503, `${path}: opens for the admin (${a.status})`);
}
const adminWrite = ["/api/admin/codes", "/api/admin/discount-codes", "/api/admin/features", "/api/admin/promo", "/api/admin/pro", "/api/admin/weekly-email", "/api/admin/data", "/api/admin/seo/guides", "/api/admin/brokers"];
for (const path of adminWrite) {
  const bad = [];
  for (const who of [...NOT_ADMIN.filter((w) => w !== "adminAsUser"), "adminAsUser", "admin2faNeeded"]) {
    const r = await post(path, who, { count: 1, days: 1 });
    if (!(REFUSED.includes(r.status) || r.status === 405)) bad.push(`${who}:${r.status}`);
  }
  ok(bad.length === 0, `POST ${path}: refused for every non-admin role${bad.length ? " (" + bad.join(", ") + ")" : ""}`);
}
// W7 (31 Dec 2026): the admin's Download DB / Download code buttons are for the owner's own admin only.
for (const path of ["/api/admin/download/db", "/api/admin/download/code"]) {
  const bad = [];
  for (const who of [...NOT_ADMIN, "admin2faNeeded"]) { const r = await get(path, who); if (r.status !== 404) bad.push(`${who}:${r.status}`); await r.body?.cancel(); }
  ok(bad.length === 0, `${path}: 404 for every non-admin role${bad.length ? " (" + bad.join(", ") + ")" : ""}`);
}
// W7: a write sent from another website's page is refused BY THE GUARD (its own message), even with a valid cookie; the same request without Origin is not.
for (const [path, who] of [["/api/admin/codes", "admin"], ["/api/account/newsletter", "free"], ["/api/account/delete", "free"]]) {
  const r = await get(path, who, { method: "POST", body: "{}", headers: { "content-type": "text/plain", origin: "https://evil.example" } });
  const j = await r.json().catch(() => ({}));
  ok(r.status === 403 && j.error === "Cross-site request refused", `POST ${path} from another site is refused by the guard (${r.status} ${j.error ?? ""})`);
  const same = await get(path, who, { method: "POST", body: "{}", headers: { "content-type": "text/plain" } });
  const sj = await same.json().catch(() => ({}));
  ok(sj.error !== "Cross-site request refused", `POST ${path} without Origin is not stopped by the guard (${same.status})`);
}
const gate = async (path, expect) => { for (const [who, want] of Object.entries(expect)) { const r = await get(path, who); ok(r.status === want, `${path} as ${who}: ${r.status} (want ${want})`); } };
await gate("/api/account/export", { visitor: 401, free: 200, premium: 200 });
await gate("/api/bonds/lookup", { visitor: 403, free: 403, plus: 200, premium: 200, pro: 200 });
await gate("/api/bonds/loss-curve", { visitor: 403, free: 403, plus: 200 });
await gate("/api/bonds/heat-map", { visitor: 404, free: 404, plus: 200 });
await gate("/api/bonds/why", { visitor: 402, free: 402, plus: 402, premium: 200, pro: 200 });
await gate("/api/credit-ratings", { visitor: 403, free: 403, premium: 403, admin: 200 });
for (const who of ["visitor"]) { const r = await get("/account", who); ok(r.status >= 300 && r.status < 400, `/account as visitor redirects to sign-in (${r.status})`); }
for (const path of ["/api/billing/checkout", "/api/billing/cancel", "/api/billing/portal", "/api/billing/change", "/api/codes/redeem", "/api/account/newsletter", "/api/pro/request"]) {
  const r = await post(path, "visitor"); ok(r.status === 401, `POST ${path} as visitor: ${r.status} (want 401)`);
}
{ const r = await post("/api/billing/checkout", "admin", { plan: "premium", interval: "month", startNow: true }); ok(r.status === 400, `admin is never charged: checkout answers ${r.status} (want 400)`); }
{ const r = await post("/api/billing/checkout", "free", { plan: "pro", interval: "month", startNow: true }); ok(r.status === 403, `Pro checkout refused for an unapproved professional: ${r.status} (want 403)`); }
{ const r = await post("/api/billing/checkout", "pro", { plan: "pro", interval: "month", startNow: true }); ok(r.status === 200, `Pro checkout allowed for the approved professional: ${r.status} (want 200)`); }
// Export holds only the caller's own data
{ const j = await (await get("/api/account/export", "free")).json(); const txt = JSON.stringify(j); ok(txt.includes("free@e2e.local") && !txt.includes("plus@e2e.local") && !txt.includes("premium@e2e.local") && !/password_hash|scrypt/i.test(txt), "export of the Free account has only its own e-mail and no password hash"); }
// "View as user" can take admin away, never give it
{ const r = await get("/api/auth/me", "adminAsUser"); const j = await r.json(); ok(j.isAdmin === false && j.asUser === true, "admin in 'view as user' mode is an ordinary customer"); }
{ const j = await (await get("/api/auth/me", "admin2faNeeded")).json(); ok(j.isAdmin === false && j.adminState === "needed", "admin without the 2FA code in this browser is an ordinary customer"); }
{ const r = await fetch(BASE + "/api/auth/me", { headers: { cookie: "tb_session=1.9999999999999.forged", "tb_as_user": "0" } }); const j = await r.json(); ok(j === null || j.email === undefined, "a forged session cookie is refused"); }
{ const r = await fetch(BASE + "/api/auth/me", { headers: { cookie: `${personas.free.cookie}; tb_mfa=${personas.admin.cookie.split("tb_mfa=")[1]}` } }); const j = await r.json(); ok(j.isAdmin === false, "an admin's 2FA cookie on a customer's session gives nothing"); }

// ---- B. Browser: sign-up, sign-in, forgot password, sign-out, double click, no sideways scroll (390 and 1400 px) ----
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome" });
const run = Date.now() % 100000;
for (const w of [1400, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, extraHTTPHeaders: { "fly-client-ip": `10.9.${w % 250}.${run % 250}` } });
  await ctx.addCookies([{ name: "tb_x", value: "1", url: BASE }]);
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript(() => localStorage.setItem("tb_cookie_consent", JSON.stringify({ necessary: true, preferences: false, statistics: false, marketing: false })));
  const noSide = async (label) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${w} ${label}: no sideways scroll`);
  const email = `ui${w}-${run}@e2e.local`;
  // sign-up with a double click on the button
  await p.goto(BASE + "/signup");
  await p.fill("input[type=email]", email); await p.fill("input[type=password]", PASSWORD); await p.check("input[type=checkbox][required]");
  await noSide("sign-up");
  await p.dblclick("button[type=submit]:has-text('Create free account')");
  await p.waitForSelector('[data-testid="welcome-modal"]', { timeout: 30000 });
  const [{ n }] = await sql`select count(*)::int n from app.users where email = ${email}`;
  ok(n === 1, `${w} sign-up with a double click makes ${n} account (want 1)`);
  await p.screenshot({ path: `${SHOTS}/roles-welcome-${w}.png` });
  await p.click("text=Let’s get started!");
  // sign out
  await p.goto(BASE + "/account"); // the Sign out button is on the account page
  await p.click("text=Sign out");
  await p.waitForURL(BASE + "/");
  await p.goto(BASE + "/account");
  ok(new URL(p.url()).pathname.startsWith("/login"), `${w} after sign-out /account sends to sign-in`);
  // wrong password, then right password
  await p.fill("input[autocomplete=username]", email); await p.fill("input[type=password]", "wrong-password"); await p.click("button[type=submit]:has-text('Sign in')");
  await p.waitForSelector("text=not correct");
  ok(true, `${w} wrong password shows the plain error`);
  await p.fill("input[type=password]", PASSWORD); await p.dblclick("button[type=submit]:has-text('Sign in')");
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  ok(true, `${w} sign-in works (double click)`);
  await p.waitForLoadState("load"); await p.waitForTimeout(1500);
  await p.goto(BASE + "/account"); await noSide("account");
  ok(!(await p.content()).includes("password_hash"), `${w} account page carries no password hash`);
  await p.screenshot({ path: `${SHOTS}/roles-account-${w}.png`, fullPage: true });
  // forgot password: same answer for a known and an unknown address (no account guessing)
  const says = [];
  for (const e of [email, `nobody-${run}@e2e.local`]) {
    const q = await ctx.newPage(); await q.addInitScript(() => localStorage.setItem("tb_cookie_consent", JSON.stringify({ necessary: true, preferences: false, statistics: false, marketing: false })));
    await q.goto(BASE + "/forgot-password"); await q.fill("input[autocomplete=username]", e); await q.click("button[type=submit]:has-text('Send the link')");
    await q.waitForTimeout(1500); says.push((await q.textContent("main")).replace(/\s+/g, " ").trim().slice(-160)); await q.close();
  }
  ok(says[0] === says[1], `${w} forgot-password answers a known and an unknown address the same`);
  // admin pages: the browser with the 2FA code gets them, customers and the unfinished admin get nothing
  for (const [who, expectAdmin] of [["free", false], ["adminAsUser", false], ["admin2faNeeded", false], ["admin", true]]) {
    // The admin account itself always sees the "Open admin" link (it leads to the 2FA step); that link is not admin data.
    const showsLink = expectAdmin || who === "admin2faNeeded";
    const c2 = await browser.newContext({ viewport: { width: w, height: 900 }, extraHTTPHeaders: { "fly-client-ip": "9.9.9.9" } });
    await c2.addCookies(personas[who].cookie.split("; ").map((kv) => ({ name: kv.split("=")[0], value: kv.slice(kv.indexOf("=") + 1), url: BASE })));
    const q = await c2.newPage(); await q.addInitScript(() => localStorage.setItem("tb_cookie_consent", JSON.stringify({ necessary: true, preferences: false, statistics: false, marketing: false })));
    await q.goto(BASE + "/admin/funnel"); const has = await q.locator("text=/Funnel/i").count();
    await q.goto(BASE + "/");
    if (showsLink) await q.locator('[data-testid="nav-admin"]').first().waitFor({ timeout: 10000 }).catch(() => {}); else await q.waitForTimeout(2500);
    const navAdmin = await q.locator('[data-testid="nav-admin"]').count();
    ok(showsLink ? navAdmin > 0 : navAdmin === 0, `${w} ${who}: "Open admin" link ${showsLink ? "shown" : "hidden"}`);
    if (!expectAdmin) { await q.goto(BASE + "/admin/funnel"); ok(!/admin-stats|Funnel/.test(await q.content()) || (await q.title()).includes("404") || (await q.textContent("body")).includes("could not be found") || (await q.textContent("body")).includes("404"), `${w} ${who}: /admin/funnel shows nothing of the admin`); }
    if (who === "admin") await q.screenshot({ path: `${SHOTS}/roles-admin-${w}.png` });
    await c2.close();
  }
  // pricing: a double click on buy makes one Stripe checkout and one customer
  const c3 = await browser.newContext({ viewport: { width: w, height: 900 }, extraHTTPHeaders: { "fly-client-ip": "9.8.7.6" } });
  await c3.addCookies(personas.plus.cookie.split("; ").map((kv) => ({ name: kv.split("=")[0], value: kv.slice(kv.indexOf("=") + 1), url: BASE })));
  await sql`update app.users set stripe_customer_id = null, subscription_status = null where id = ${personas.plus.id}`;
  const q = await c3.newPage(); await q.addInitScript(() => localStorage.setItem("tb_cookie_consent", JSON.stringify({ necessary: true, preferences: false, statistics: false, marketing: false })));
  await q.goto(BASE + "/pricing");
  const st0 = await (await fetch(MOCK + "/__state", { headers: KEY })).json();
  await q.check('[data-testid="start-now-premium"]');
  await Promise.all([q.waitForURL(/3312\/pay\//, { timeout: 30000 }).catch(() => {}), q.dblclick('[data-testid="buy-premium"]').catch(() => {})]);
  await q.waitForTimeout(1000);
  const st1 = await (await fetch(MOCK + "/__state", { headers: KEY })).json();
  ok(st1.customers.length - st0.customers.length === 1, `${w} pricing: double click on buy made ${st1.customers.length - st0.customers.length} Stripe customer(s) (want 1)`);
  ok(st1.sessions.length - st0.sessions.length >= 1 && st1.sessions.length - st0.sessions.length <= 2, `${w} pricing: ${st1.sessions.length - st0.sessions.length} checkout session(s) for the double click (1 ideal, 2 tolerated)`);
  await c3.close();
  ok(errs.length === 0, `${w} no script errors on the pages visited${errs.length ? ": " + errs[0] : ""}`);
  await ctx.close();
}
await browser.close();
await sql.end();
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
