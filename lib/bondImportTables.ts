import { accountsSql } from "./accounts";
import { ensureLinks } from "./dbLinks";
import { importedSeniorityText, type ImportRow } from "./bondImportParse";

// The tables of the bond import and the "fill missing seniority from an import" switch, split out of lib/bondImportDb.ts (31 Dec 2026): the bond
// loader (lib/bonds.ts) needs only importedSeniorityMap(), while the rest of the import code needs the bond loader, which ran in a circle
// (bonds > bondImportDb > bonds). No behaviour change; lib/bondImportDb.ts re-exports every name below.

let ready: Promise<void> | null = null;
export async function bondImportSql() {
  const s = await accountsSql();
  ready ??= (async () => {
    await s`
      create table if not exists app.bond_import_batches (
        id bigserial primary key,
        file_name text not null,
        file_sha256 text not null,
        imported_at timestamptz not null default now(),
        sheet text not null,
        rows_read integer not null,
        rows_imported integer not null,
        summary jsonb not null
      )`;
    await s`
      create table if not exists app.bond_import_rows (
        batch_id bigint not null,
        isin text not null,
        issuer text,
        description text,
        coupon real,
        maturity date,
        agency_rating text,
        risk_grade text,
        ir text,
        br text,
        risk_pay text,
        ytm real,
        duration real,
        price real,
        seniority text,
        verdict text,
        recommendation text,
        raw jsonb not null,
        primary key (batch_id, isin)
      )`;
    await s`
      create table if not exists app.bond_import_settings (
        key text primary key,
        value text not null
      )`;
    await ensureLinks(s);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  return s;
}

export async function bondImportTablesReady(): Promise<void> {
  await bondImportSql();
}

const SENIORITY_KEY = "use_imported_seniority";
export async function seniorityFillOn(): Promise<boolean> {
  const s = await bondImportSql();
  const r = await s<{ value: string }[]>`select value from app.bond_import_settings where key = ${SENIORITY_KEY}`;
  return r[0]?.value === "on";
}
export async function setSeniorityFill(on: boolean) {
  const s = await bondImportSql();
  await s`insert into app.bond_import_settings (key, value) values (${SENIORITY_KEY}, ${on ? "on" : "off"}) on conflict (key) do update set value = excluded.value`;
}

/** isin -> seniority text taken from the newest import, used only where the bond copy has none (and only when switched on). */
export async function importedSeniorityMap(): Promise<Map<string, string>> {
  try {
    if (!(await seniorityFillOn())) return new Map();
    const s = await bondImportSql();
    const rows = await s<{ isin: string; raw: ImportRow["raw"]; seniority: string | null }[]>`
      select distinct on (isin) isin, raw, seniority from app.bond_import_rows order by isin, batch_id desc`;
    const out = new Map<string, string>();
    for (const r of rows) {
      const t = importedSeniorityText({ seniority: r.seniority, raw: r.raw } as ImportRow);
      if (t) out.set(r.isin, t);
    }
    return out;
  } catch {
    return new Map();
  }
}
