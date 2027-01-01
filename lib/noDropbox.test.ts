import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Owner rule, 29 Dec 2026: backups go only to OneDrive ("CLAUDE WEEKLY B-UP"). No code or workflow may talk to Dropbox again.
// Documents are not scanned: they record the history.
const ROOT = path.resolve(__dirname, "..");
const FOLDERS = ["app", "components", "lib", "scripts", "db", ".github"];
const FILES = ["package.json", "Dockerfile", "fly.toml", ".env.example", "instrumentation.ts", "instrumentation-node.ts", "middleware.ts"];
const SELF = "lib/noDropbox.test.ts";
const DROPBOX_CALL = /dropboxapi\.com|dropbox\.com\/|DROPBOX_[A-Z]|["']dropbox["']|new Dropbox\(|\bfilesUpload|\bdropbox:|uses:\s*\S*dropbox/i;

const walk = (dir: string): string[] =>
  readdirSync(path.join(ROOT, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (name === "node_modules") return [];
    return statSync(path.join(ROOT, rel)).isDirectory() ? walk(rel) : [rel];
  });

describe("Dropbox is discontinued", () => {
  it("the pattern catches an upload", () => {
    for (const s of ['fetch("https://content.dropboxapi.com/2/files/upload")', "process.env.DROPBOX_REFRESH_TOKEN", 'import { Dropbox } from "dropbox"', "rclone copy x dropbox:backups"]) expect(s).toMatch(DROPBOX_CALL);
  });

  it("no code, script or workflow calls Dropbox", () => {
    const hits = [...FOLDERS.flatMap(walk), ...FILES]
      .filter((file) => file !== SELF && DROPBOX_CALL.test(readFileSync(path.join(ROOT, file), "utf8")));
    expect(hits).toEqual([]);
  });
});
