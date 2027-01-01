import { accountsConfigured, accountsSql } from "./accounts";
import { cleanConfig, defaultConfig, type BandConfig } from "./riskBands";
import type { StoredBands } from "./riskBandsBuild";
import { CACHE_MS, onWindowRefresh } from "./idleWindow";

// The band table (editable at /admin/risk-bands) and the stored portfolios (owner, 27/10/2026). Config is read at most once per window
// (2.5 hours) per server. Stored portfolios live in app.frontier_cache under "bands:" keys, so the same clean-up and backup apply; the newest set for the
// same filter, horizon and band table is served when the data moved a little (a release or a price refresh never leaves the finder empty).

let ready: Promise<void> | null = null;
/** Builds this module's tables (used by the schema test). */
export const riskBandTablesReady = async (): Promise<void> => { await sql(); };
async function sql() {
  const s = await accountsSql();
  ready ??= (async () => {
    await s`create table if not exists app.risk_band_config (key text primary key, data jsonb not null, updated_at timestamptz not null default now())`;
    await s`create table if not exists app.frontier_cache (key text primary key, data jsonb not null, created_at timestamptz not null default now())`;
  })().catch((e) => { ready = null; throw e; });
  await ready;
  return s;
}

let cache: { at: number; v: BandConfig } | null = null;

// Renewed with the other caches in the 2-hour window (lib/idleWindow.ts); a save updates it at once.
onWindowRefresh(async () => { const old = cache; if (!old) return; cache = null; await loadBandConfig(); if (!cache) cache = { ...old, at: Date.now() }; });   // a failed read keeps the old value

export async function loadBandConfig(): Promise<BandConfig> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.v;
  let v = defaultConfig();
  if (accountsConfigured()) {
    try {
      const s = await sql();
      const rows = await s`select data from app.risk_band_config where key = 'bands'`;
      const c = rows[0] ? cleanConfig(rows[0].data) : null;
      if (c) v = c;
    } catch (e) {
      console.error("[risk-bands] config load failed:", (e as Error).message);
      return v;
    }
  }
  cache = { at: Date.now(), v };
  return v;
}

/** Saves the band table; returns the clean config or null when the input is out of range. */
export async function saveBandConfig(raw: unknown): Promise<BandConfig | null> {
  const c = cleanConfig(raw);
  if (!c) return null;
  const s = await sql();
  await s`insert into app.risk_band_config (key, data) values ('bands', ${s.json(c as never)}) on conflict (key) do update set data = excluded.data, updated_at = now()`;
  cache = { at: Date.now(), v: c };
  return c;
}

const esc = (x: string) => x.replace(/[\\%_]/g, "\\$&");
const keyOf = (key: string) => `bands:${key}`;

/** Stored bands for this key, or the newest set for the same filter, horizon and band table (stale = true). */
// Answers (also "nothing stored") are kept in memory for 2.5 hours and re-read together in the 2-hour window (lib/idleWindow.ts); a save drops them.
const storedMemo = new Map<string, { at: number; v: { data: StoredBands; stale: boolean } | null }>();
onWindowRefresh(async () => { for (const k of [...storedMemo.keys()]) { const v = await readStoredBands(k, true); if (v !== undefined) storedMemo.set(k, { at: Date.now(), v }); } });
export async function loadStoredBands(key: string): Promise<{ data: StoredBands; stale: boolean } | null> {
  if (!accountsConfigured()) return null;
  const hit = storedMemo.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.v;
  const v = await readStoredBands(key, false);
  if (v === undefined) return null;   // the read failed: nothing is remembered
  if (storedMemo.size > 48) storedMemo.clear();
  storedMemo.set(key, { at: Date.now(), v });
  return v;
}

/** undefined = the read failed (never remembered). */
async function readStoredBands(key: string, _window: boolean): Promise<{ data: StoredBands; stale: boolean } | null | undefined> {
  try {
    const s = await sql();
    const k = keyOf(key);
    const exact = await s`select data from app.frontier_cache where key = ${k}`;
    if (exact[0]) return { data: exact[0].data as StoredBands, stale: false };
    const rest = k.slice(k.indexOf("|"));
    const near = await s`select data from app.frontier_cache where key like ${"bands:%" + esc(rest)} order by created_at desc limit 1`;
    if (near[0]) return { data: near[0].data as StoredBands, stale: true };
    // Last resort (owner, 02/12/2026: the site never goes empty because data is old): the newest set for the same filter, horizon and band table, whatever the spec or group-table version.
    const parts = key.split("|");
    if (parts.length >= 5) {
      const loose = await s`select data from app.frontier_cache where key like ${"bands:%|" + esc(parts[1]) + "|" + esc(parts[2]) + "|" + esc(parts[3]) + "|" + esc(parts[4]) + "|%"} order by created_at desc limit 1`;
      if (loose[0]) return { data: loose[0].data as StoredBands, stale: true };
    }
    return null;
  } catch (e) {
    console.error("[risk-bands] load failed:", (e as Error).message);
    return undefined;
  }
}

export async function saveStoredBands(key: string, data: StoredBands): Promise<void> {
  if (!accountsConfigured()) return;
  try {
    const s = await sql();
    const k = keyOf(key);
    const rest = k.slice(k.indexOf("|"));
    await s.begin(async (tx) => {
      await tx`delete from app.frontier_cache where key like ${"bands:%" + esc(rest)} and key <> ${k}`;
      await tx`insert into app.frontier_cache (key, data) values (${k}, ${s.json(data as never)}) on conflict (key) do update set data = excluded.data, created_at = now()`;
    });
    storedMemo.clear();
  } catch (e) {
    console.error("[risk-bands] save failed:", (e as Error).message);
  }
}
