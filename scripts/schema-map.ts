// Regenerates docs/schema-map.md from docs/database-schema.txt and lib/schemaRegister.ts. No database needed.
// Usage: npx vite-node -c vitest.config.ts scripts/schema-map.ts          (writes the file)
//        npx vite-node -c vitest.config.ts scripts/schema-map.ts --check  (exit 1 when the file is out of date)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readSchema, ROOT } from "@/lib/schemaParse";
import { renderSchemaMap } from "@/lib/schemaMap";

const file = path.join(ROOT, "docs", "schema-map.md");
const text = renderSchemaMap(readSchema());
if (process.argv.includes("--check")) {
  let current = "";
  try { current = readFileSync(file, "utf8"); } catch { /* missing */ }
  if (current !== text) { console.error("docs/schema-map.md is out of date: run scripts/schema-map.ts"); process.exit(1); }
  console.log("docs/schema-map.md is up to date");
} else {
  writeFileSync(file, text);
  console.log(`wrote docs/schema-map.md (${text.split("\n").length} lines)`);
}
