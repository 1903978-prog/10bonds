// Sending-domain state of the e-mail module, split out of lib/email.ts (31 Dec 2026) so lib/accounts.ts can ask "is e-mail on?" without
// importing the module that sends (and logs) e-mail: that import ran in a circle (accounts > email > emailLog > accounts). No behaviour change;
// lib/email.ts re-exports every name below.
// E-mails count as "on" only once Resend says the sending domain is verified: until then a confirmation
// e-mail would never arrive and new accounts (and the admin) would wait for a link that cannot come.
let domainVerified = true; // optimistic: a restart must not hide the confirmation prompt; the first Resend answer corrects it
let checkedAt = 0;
let checking: Promise<void> | null = null;
let lastRefusedAt = 0;

/** Called by the sender when Resend refused a message: a later "sending only" key check reads it. */
export function noteSendRefused() { lastRefusedAt = Date.now(); }

/** The domain part of EMAIL_FROM ("10BONDS <noreply@10bonds.com>" -> "10bonds.com"). */
export function fromDomain(from = process.env.EMAIL_FROM ?? ""): string | null {
  const m = from.match(/@([a-z0-9.-]+)>?\s*$/i);
  return m ? m[1].toLowerCase() : null;
}

export function markEmailDomainVerified(v: boolean) {
  domainVerified = v;
  checkedAt = Date.now();
}

async function refreshDomain() {
  const domain = fromDomain();
  if (!domain || !process.env.RESEND_API_KEY) return;
  if (domain === "resend.dev") return markEmailDomainVerified(true);
  try {
    const r = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` }, signal: AbortSignal.timeout(8000) });
    // A "sending only" key may not list domains (401): then the only proof is a send, so try and learn from the answer.
    if (r.status === 401) return markEmailDomainVerified(Date.now() - lastRefusedAt > 1_800_000);
    if (!r.ok) return;
    const b = (await r.json()) as { data?: { name: string; status: string }[] };
    markEmailDomainVerified(Boolean(b.data?.some((d) => d.name === domain && d.status === "verified")));
  } catch {
    /* keep the last answer */
  }
}

export function emailConfigured(): boolean {
  if (!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)) return false;
  if (Date.now() - checkedAt > (domainVerified ? 3_600_000 : 300_000) && !checking) {
    checking = refreshDomain().finally(() => { checking = null; });
  }
  return domainVerified;
}

/** Like emailConfigured, but waits for Resend's answer when it has not been asked yet (just after a restart). */
export async function emailReady(): Promise<boolean> {
  if (!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)) return false;
  if (emailConfigured()) return true;
  if (!checking) checking = refreshDomain().finally(() => { checking = null; });
  await checking;
  return domainVerified;
}
