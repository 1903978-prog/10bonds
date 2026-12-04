import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// Shared reading of the database design, used by the schema map generator (scripts/schema-map.ts), the whole-schema review
// (scripts/schema-review.ts) and the CI test (lib/schemaGuard.test.ts). No database needed: the schema is read from
// docs/database-schema.txt (which lib/schema.db.test.ts proves equals what the app's setup code builds) and the source files.

export type Column = { name: string; type: string; notNull: boolean };
export type Table = { name: string; columns: Column[] };
export type ForeignKey = { table: string; columns: string[]; parent: string; parentColumns: string[]; onDelete: string };
export type Schema = { tables: Table[]; foreignKeys: ForeignKey[]; primaryKeys: Record<string, string[]> };

export const ROOT = path.join(__dirname, "..");

/** Reads docs/database-schema.txt: tables with their columns, plus foreign keys and primary keys from its "constraints" part. */
export function parseSchemaFile(text: string): Schema {
  const tables: Table[] = [];
  const foreignKeys: ForeignKey[] = [];
  const primaryKeys: Record<string, string[]> = {};
  let part: "tables" | "constraints" | "indexes" = "tables";
  let cur: Table | null = null;
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    if (line.startsWith("#")) continue;
    if (line === "constraints") { part = "constraints"; continue; }
    if (line === "indexes") { part = "indexes"; continue; }
    if (part === "tables") {
      const t = /^table app\.([a-z0-9_]+)$/.exec(line);
      if (t) { cur = { name: t[1], columns: [] }; tables.push(cur); continue; }
      const c = /^ {2}([a-z0-9_]+) (.+)$/.exec(line);
      if (c && cur) {
        const notNull = / not null/.test(c[2]);
        cur.columns.push({ name: c[1], type: c[2].replace(/ not null.*$/, "").replace(/ default .*$/, ""), notNull });
      }
    } else if (part === "constraints") {
      const m = /^ {2}app\.([a-z0-9_]+) (\S+): (.+)$/.exec(line);
      if (!m) continue;
      const fk = /^FOREIGN KEY \(([^)]+)\) REFERENCES app\.([a-z0-9_]+)\(([^)]+)\)(.*)$/.exec(m[3]);
      if (fk) {
        const del = /ON DELETE (CASCADE|SET NULL|SET DEFAULT|RESTRICT|NO ACTION)/.exec(fk[4]);
        foreignKeys.push({ table: m[1], columns: fk[1].split(",").map((s) => s.trim()), parent: fk[2], parentColumns: fk[3].split(",").map((s) => s.trim()), onDelete: del ? del[1].toLowerCase() : "no action" });
      }
      const pk = /^PRIMARY KEY \(([^)]+)\)/.exec(m[3]);
      if (pk) primaryKeys[m[1]] = pk[1].split(",").map((s) => s.trim());
    }
  }
  return { tables, foreignKeys, primaryKeys };
}

export function readSchema(root = ROOT): Schema {
  return parseSchemaFile(readFileSync(path.join(root, "docs", "database-schema.txt"), "utf8"));
}

// ---- Source scanning ----

const SOURCE_DIRS = ["lib", "app", "scripts", "components", "db", "classification"];
/** Single files at the repository root that can also run SQL. */
const ROOT_FILES = ["instrumentation.ts", "instrumentation-node.ts", "middleware.ts", "graceful-exit.cjs"];

function walk(dir: string): string[] {
  let names: string[];
  try { names = readdirSync(dir); } catch { return []; }
  return names.flatMap((n) => {
    if (n === "node_modules" || n.startsWith(".")) return [];
    const f = path.join(dir, n);
    if (statSync(f).isDirectory()) return walk(f);
    return /\.(ts|tsx|mjs|js|sql|sh)$/.test(n) && !/\.test\.(ts|tsx)$/.test(n) ? [f] : [];
  });
}

export function sourceFiles(root = ROOT): string[] {
  return [...SOURCE_DIRS.flatMap((d) => walk(path.join(root, d))), ...ROOT_FILES.map((f) => path.join(root, f)).filter((f) => { try { return statSync(f).isFile(); } catch { return false; } })];
}

/** Tables created by code: schema-qualified "create table [if not exists] app.name", or an unqualified one followed by "(" (setup SQL). */
export function findCreatedTables(root = ROOT): { table: string; file: string }[] {
  const found: { table: string; file: string }[] = [];
  const re = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:app\.([a-z_][a-z0-9_]*)|([a-z_][a-z0-9_]*)\s*\()/gi;
  for (const f of sourceFiles(root)) {
    if (/schemaParse\.ts$|schemaRegister\.ts$|schema-(map|review)\.ts$/.test(f)) continue;
    const text = readFileSync(f, "utf8");
    for (const m of text.matchAll(re)) found.push({ table: (m[1] ?? m[2]).toLowerCase(), file: path.relative(root, f) });
  }
  return found;
}

/**
 * Any "create table" the main pattern above cannot read (unlogged, quoted name, name built with ${...}, "as select", "(like x)").
 * The guard test fails on these, so a table created in an unusual way can never pass unseen. Temporary tables are ignored.
 */
export function findUnreadableCreates(root = ROOT): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  const any = /create\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?[^\n(]{0,60}\(?/gi;
  const known = /^create\s+table\s+(?:if\s+not\s+exists\s+)?(?:app\.([a-z_][a-z0-9_]*)|([a-z_][a-z0-9_]*)\s*\()/i;
  for (const f of sourceFiles(root)) {
    if (/schemaParse\.ts$|schemaRegister\.ts$|schema-(map|review)\.ts$/.test(f)) continue;
    // Comment lines are ignored (they talk about "create table" without creating one).
    const text = readFileSync(f, "utf8").split(/\r?\n/).filter((l) => !/^\s*(\/\/|\*|\/\*|--|#)/.test(l)).join("\n");
    for (const m of text.matchAll(any)) {
      const t = m[0].trim();
      if (known.test(t) && !/^create\s+unlogged/i.test(t)) continue;
      out.push({ file: path.relative(root, f), text: t.slice(0, 80) });
    }
  }
  return out;
}

/** Source files that read or write each table (any mention of app.<table> other than its own create statement). */
export function findTableUsers(tables: string[], root = ROOT): Record<string, string[]> {
  const out: Record<string, Set<string>> = Object.fromEntries(tables.map((t) => [t, new Set<string>()]));
  for (const f of sourceFiles(root)) {
    if (/schemaParse\.ts$|schemaRegister\.ts$|schema-(map|review)\.ts$/.test(f)) continue;
    const text = readFileSync(f, "utf8").replace(/create\s+table\s+(?:if\s+not\s+exists\s+)?app\.[a-z_0-9]+/gi, "");
    for (const m of text.matchAll(/\bapp\.([a-z_][a-z0-9_]*)/g)) if (out[m[1]]) out[m[1]].add(path.relative(root, f));
  }
  return Object.fromEntries(Object.entries(out).map(([t, s]) => [t, [...s].sort()]));
}

// ---- Reference-looking columns ----

/** Column names that look like a pointer to another table or to a closed list. */
const REFERENCE_PATTERNS: RegExp[] = [/_ids?$/, /^isin$/, /^bond_codes?$/, /_by$/, /^by_email$/, /^batch$/, /^worker\w*$/, /^visitor\w*$/];

export function looksLikeReference(column: string): boolean {
  return REFERENCE_PATTERNS.some((p) => p.test(column));
}

/** Reference-looking columns with no database link. A column that is the table's own single-column primary key is not a reference. */
export function unlinkedReferenceColumns(schema: Schema): { table: string; column: string }[] {
  const linked = new Set(schema.foreignKeys.flatMap((f) => f.columns.map((c) => `${f.table}.${c}`)));
  const out: { table: string; column: string }[] = [];
  for (const t of schema.tables) {
    const pk = schema.primaryKeys[t.name] ?? [];
    for (const c of t.columns) {
      if (!looksLikeReference(c.name) || linked.has(`${t.name}.${c.name}`)) continue;
      if (pk.length === 1 && pk[0] === c.name) continue;
      out.push({ table: t.name, column: c.name });
    }
  }
  return out;
}

// ---- Decision log (docs/decisions.md) ----

export type Decision = { id: string; title: string; date: string; approvedBy: string | null; kind: string; allowlistCount: number | null; allowlistSha256: string | null; allowlistGrowthApprovedBy: string | null };

/** Entries look like "## DEC-0001: title" followed by "- Key: value" lines. An approval counts only when it names Livio. */
export function parseDecisions(text: string): Decision[] {
  const out: Decision[] = [];
  const blocks = text.split(/^## (?=DEC-\d{4}\b)/m).slice(1);
  for (const b of blocks) {
    const head = /^(DEC-\d{4})[:\s]+(.*)$/m.exec(b);
    if (!head) continue;
    const field = (k: string) => new RegExp(`^- ${k}: (.+)$`, "mi").exec(b)?.[1].trim() ?? null;
    const by = field("Approved by");
    const count = field("Allowlist count");
    out.push({
      id: head[1], title: head[2].trim(), date: field("Date") ?? "", approvedBy: by && /livio/i.test(by) ? by : null, kind: field("Kind") ?? "",
      allowlistCount: count ? Number(count) : null, allowlistSha256: field("Allowlist sha256"), allowlistGrowthApprovedBy: (() => { const g = field("Allowlist growth approved by"); return g && /livio/i.test(g) ? g : null; })(),
    });
  }
  return out;
}

export function readDecisions(root = ROOT): Decision[] {
  try { return parseDecisions(readFileSync(path.join(root, "docs", "decisions.md"), "utf8")); } catch { return []; }
}

/** Count and fingerprint of the list of existing reference columns left without a database link ("table.column", sorted). */
export function allowlistFingerprint(entries: string[]): { count: number; sha256: string } {
  const sorted = [...new Set(entries)].sort();
  return { count: sorted.length, sha256: createHash("sha256").update(sorted.join("\n")).digest("hex") };
}

// ---- Naming patterns (apply to NEW tables only; existing tables are never renamed) ----

export type TableKind = "entity" | "list" | "link" | "log" | "settings" | "cache";

/** Naming patterns for NEW tables (SCHEMA-CHECKLIST g). Existing tables are never renamed; the review script only reports them. */
export const NAMING_SUFFIX: Record<Exclude<TableKind, "entity">, string> = { list: "_list", link: "_links", log: "_log" /* or _history */, settings: "_settings", cache: "_cache" };

/** Returns what is wrong with a table name for its kind, or null. */
export function namingBreak(name: string, kind: TableKind): string | null {
  if (!/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(name)) return "not lower-case words joined by underscores";
  if (kind === "entity") return name.endsWith("s") && !/_(list|links|log|settings|cache)$/.test(name) ? null : "a main-entity table is named by a plural noun (ending in s)";
  if (kind === "log" && name.endsWith("_history")) return null;
  return name.endsWith(NAMING_SUFFIX[kind]) ? null : `a ${kind} table ends with ${NAMING_SUFFIX[kind]}`;
}
