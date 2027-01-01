// Content check for the restore test (scripts/backup-accounts.sh): the same SQL runs on the live database (in the
// dump's snapshot) and on the restored copy, and the two outputs must match. Covers every table of the schema:
//   table|<name>|<rows>|<md5 of all row hashes, sorted>    (no sampling; needs no primary key)
//   fk|<table>.<constraint>|valid or notvalid|<rows without a parent>
// Only names, counts and hashes are read out, never data.
// Usage: node scripts/backup-check.mjs sql   |   node scripts/backup-check.mjs compare <live.txt> <restored.txt>
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** psql script (run with -X -q -A -t -F'|' -v ON_ERROR_STOP=1). Ends with the line "end" so a cut-off output fails. */
export function buildCheckSql(schema = "app") {
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error("bad schema name");
  return `-- the text form of a row depends on these: fix them so both servers print it the same way
set datestyle = 'ISO, MDY';
set timezone = 'UTC';
set intervalstyle = 'postgres';
set extra_float_digits = 1;
set bytea_output = 'hex';
set search_path = '';
select format('select ''table'', %L, count(*), md5(coalesce(string_agg(md5(t::text), '''' order by md5(t::text) collate "C"), '''')) from %I.%I t', tablename, schemaname, tablename)
  from pg_catalog.pg_tables where schemaname = '${schema}' order by tablename
\\gexec
select format('select ''fk'', %L, %L, count(*) from %s c where %s and not exists (select 1 from %s p where %s)',
    r.relname || '.' || f.conname, case when f.convalidated then 'valid' else 'notvalid' end,
    f.conrelid::regclass, k.filled, f.confrelid::regclass, k.same)
  from pg_catalog.pg_constraint f
  join pg_catalog.pg_class r on r.oid = f.conrelid
  join pg_catalog.pg_namespace n on n.oid = r.relnamespace
  cross join lateral (
    select string_agg(format('c.%I is not null', a.attname), ' and ' order by u.i) as filled,
           string_agg(format('p.%I = c.%I', b.attname, a.attname), ' and ' order by u.i) as same
    from unnest(f.conkey, f.confkey) with ordinality as u(child, parent, i)
    join pg_catalog.pg_attribute a on a.attrelid = f.conrelid and a.attnum = u.child
    join pg_catalog.pg_attribute b on b.attrelid = f.confrelid and b.attnum = u.parent
  ) k
  where f.contype = 'f' and f.conparentid = 0 and n.nspname = '${schema}'
  order by r.relname, f.conname
\\gexec
select 'end';
`;
}

function parse(text) {
  const rows = new Map();
  let ended = false;
  for (const line of text.split("\n")) {
    const p = line.trim().split("|");
    if (p[0] === "end") ended = true;
    else if (p[0] === "table" && p.length === 4) rows.set(`table ${p[1]}`, { count: Number(p[2]), hash: p[3] });
    else if (p[0] === "fk" && p.length === 4) rows.set(`fk ${p[1]}`, { valid: p[2] === "valid", count: Number(p[3]) });
  }
  return { rows, ended };
}

/**
 * Compares the two outputs. A validated foreign key must have no orphan rows in the copy. A NOT VALID one was added
 * over old rows on purpose, so its orphan count only has to equal the live one.
 */
export function compareChecks(liveText, restoredText) {
  const live = parse(liveText);
  const copy = parse(restoredText);
  const errors = [];
  const lines = [];
  if (!live.ended) errors.push("live check output is incomplete");
  if (!copy.ended) errors.push("restored check output is incomplete");
  if (![...live.rows.keys()].some((k) => k.startsWith("table "))) errors.push("no tables were checked");
  for (const [key, a] of live.rows) {
    const b = copy.rows.get(key);
    if (!b) {
      errors.push(`MISSING ${key}`);
      continue;
    }
    const before = errors.length;
    if (key.startsWith("table ")) {
      if (a.count !== b.count) errors.push(`ROWS DIFFER ${key}: ${a.count} / ${b.count}`);
      else if (a.hash !== b.hash) errors.push(`CONTENT DIFFERS ${key}`);
    } else {
      if (a.valid !== b.valid) errors.push(`CONSTRAINT STATE DIFFERS ${key}`);
      if (b.valid && b.count !== 0) errors.push(`ORPHAN ROWS ${key}: ${b.count}`);
      else if (a.count !== b.count) errors.push(`ORPHAN ROWS DIFFER ${key}: ${a.count} / ${b.count}`);
    }
    lines.push(`${key.padEnd(60)} ${String(a.count).padStart(8)} / ${String(b.count).padEnd(8)} ${errors.length === before ? "ok" : "DIFF"}`);
  }
  for (const key of copy.rows.keys()) if (!live.rows.has(key)) errors.push(`UNEXPECTED ${key}`);
  return { ok: errors.length === 0, errors, lines };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === "sql") process.stdout.write(buildCheckSql());
  else if (cmd === "compare" && a && b) {
    const r = compareChecks(readFileSync(a, "utf8"), readFileSync(b, "utf8"));
    console.log([...r.lines, ...r.errors].join("\n"));
    process.exit(r.ok ? 0 : 1);
  } else {
    console.error("Usage: backup-check.mjs sql | compare <live.txt> <restored.txt>");
    process.exit(2);
  }
}
