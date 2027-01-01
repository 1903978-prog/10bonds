import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

// CLAUDE.md cost rule: every workflow has a concurrency group; writers of production are never cancelled mid-run.
const dir = ".github/workflows";
const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
const text = (f: string) => readFileSync(`${dir}/${f}`, "utf8").replace(/\r/g, "");
// Top-level block, or the one-line form `concurrency: name` (which never cancels).
const concurrency = (f: string) => text(f).match(/^concurrency:(?:[ \t]+(\S.*)|\n((?:[ \t]+.*\n)+))/m);

const neverCancel = ["ai-citations", "backup", "deploy", "rollback", "db-link-repair", "drop-bond-prices-daily",
  "email-check", "landing-snapshot", "lighthouse", "seo-after-deploy", "seo-daily", "weekly-email", "weekly-monday"];

describe("workflow concurrency", () => {
  it.each(files)("%s has a concurrency group", (f) => {
    const m = concurrency(f);
    expect(m, `${f}: add a top-level concurrency group`).not.toBeNull();
    if (m![2]) {
      expect(m![2]).toMatch(/^\s+group: \S/m);
      expect(m![2]).toMatch(/^\s+cancel-in-progress: (true|false)$/m);
    }
  });

  it.each(neverCancel)("%s is never cancelled mid-run", (name) => {
    expect(concurrency(`${name}.yml`)![0]).not.toMatch(/cancel-in-progress: true/);
  });

  it("called workflows do not name their group after github.workflow (it is the caller's there)", () => {
    for (const f of files.filter((n) => /^\s+workflow_call:/m.test(text(n))))
      expect(concurrency(f)![0], f).not.toMatch(/group: \$\{\{ github\.workflow/);
  });
});
