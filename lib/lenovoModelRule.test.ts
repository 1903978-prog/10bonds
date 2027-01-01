/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// Lenovo model rule (Livio, 04 Nov 2026): only qwen3:8b, never any other model, and every request sets keep_alive.
const root = join(__dirname, "..");
const importNative = createRequire(import.meta.url)("./workerTestImport.cjs") as (specifier: string) => Promise<unknown>;

function codeFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" || e.name.startsWith(".") ? [] : codeFiles(p);
    return /\.(tsx?|[cm]?jsx?|ps1|bat|sh|py)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}
const all = ["app", "components", "lib", "scripts"].flatMap(codeFiles);
const read = (p: string) => readFileSync(join(root, p), "utf8");
const workerDir = join("scripts", "credit-worker");
const workerFiles = all.filter((p) => !relative(workerDir, p).startsWith(".."));

describe("Lenovo model rule", () => {
  it("names no qwen or BGE model other than qwen3:8b anywhere in code", () => {
    const bad = all.flatMap((p) => (read(p).match(/\bqwen[\w.-]*:[\w.-]*\w|\bqwen\d*\.\d[\w.-]*\w|\bbge-[\w.:-]*\w/gi) ?? []).filter((m) => m !== "qwen3:8b").map((m) => `${p}: ${m}`));
    expect(bad).toEqual([]);
  });
  it("names no other local model family in the Lenovo worker", () => {
    expect(workerFiles).toContain(join(workerDir, "worker.mjs"));
    const bad = workerFiles.flatMap((p) => (read(p).match(/\b(llama\d|llama-?\d|mistral|mixtral|gemma\d?|deepseek|nomic-embed|mxbai|all-minilm|phi-?\d|smollm|granite\d)[\w.:-]*/gi) ?? []).map((m) => `${p}: ${m}`));
    expect(bad).toEqual([]);
  });
  it("sends model requests only from the Lenovo worker, through one builder, and never embeds, generates or pulls", () => {
    const callers = all.filter((p) => /\/api\/(chat|generate|embed|embeddings|pull)\b/.test(read(p)));
    expect(callers).toEqual([join(workerDir, "worker.mjs")]);
    const src = read(join(workerDir, "worker.mjs"));
    expect(src.match(/\/api\/(chat|generate|embed|embeddings|pull)\b/g)).toEqual(["/api/chat"]);
    expect(src).toContain("const body = { model: ONLY_MODEL, stream: true, format, keep_alive: KEEP_ALIVE,");
    expect(src.match(/ollamaChat\(/g)).toHaveLength(2); // the definition and one call
    expect(src).toMatch(/const body = chatBody\(/);
    expect(src).toContain("return ollamaChat(body,");
  });
  it("builds every request with qwen3:8b and keep_alive", async () => {
    process.env.WORKER_TOKEN = "crw_test";
    process.env.OLLAMA_MODEL = "test";
    const w = (await importNative(new URL("../scripts/credit-worker/worker.mjs", import.meta.url).href)) as any;
    for (const think of [undefined, false, true]) {
      const body = w.chatBody({ format: "json", messages: [], think });
      expect(body.model).toBe("qwen3:8b");
      expect(body.keep_alive).toBeTruthy();
    }
  });
});
