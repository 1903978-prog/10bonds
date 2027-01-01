// Regenerates docs/GLOSSARY.md from lib/kpiGlossary.ts (writes one doc, nothing else).
import { writeFileSync } from "node:fs";
import { glossaryMarkdown } from "../lib/kpiGlossaryDoc";

writeFileSync("docs/GLOSSARY.md", glossaryMarkdown());
