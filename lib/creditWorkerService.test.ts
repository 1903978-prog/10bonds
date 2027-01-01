/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { workerAlerts } from "./creditResearchDb";

// Unattended 24/7 running of the Lenovo credit worker (12 Nov 2026 audit: the worker was silent 2-12 Nov).
const dir = join(__dirname, "../scripts/credit-worker");
const read = (n: string) => readFileSync(join(dir, n), "utf8");
const importNative = createRequire(import.meta.url)("./workerTestImport.cjs") as (specifier: string) => Promise<unknown>;
async function worker() {
  process.env.WORKER_TOKEN = "crw_test";
  const workerUrl = new URL("../scripts/credit-worker/worker.mjs", import.meta.url).href;
  return (await importNative(workerUrl)) as any;
}

describe("credit worker installer and supervisor", () => {
  it("pins the exact reviewed files (run node scripts/credit-worker/pin.mjs after a change)", () => {
    const ps = read("install-service.ps1");
    for (const n of ["worker.mjs", "package.json", "run-worker.ps1"]) {
      const source = readFileSync(join(dir, n), "utf8").replace(/\r\n/g, "\n");
      const sha = createHash("sha256").update(source).digest("hex");
      expect(ps).toContain(`'${n}'`);
      expect(ps.match(new RegExp(`'${n.replace(".", "\\.")}'\\s*=\\s*'([0-9a-f]{64})'`))?.[1]).toBe(sha);
    }
  });
  it("starts before sign-in, after resume and as a watchdog; one copy; no time limit; restarts on failure", () => {
    const ps = read("install-service.ps1");
    expect(ps).toMatch(/New-ScheduledTaskTrigger -AtStartup/);
    expect(ps).toMatch(/Power-Troubleshooter'\] and EventID=1/);
    expect(ps).toMatch(/-RepetitionInterval \(New-TimeSpan -Minutes 5\)/);
    expect(ps).toMatch(/-LogonType S4U/);
    expect(ps).toMatch(/-MultipleInstances IgnoreNew/);
    expect(ps).toMatch(/-ExecutionTimeLimit \(\[TimeSpan\]::Zero\)/);
    expect(ps).toMatch(/-RestartCount 999/);
    expect(read("run-worker.ps1")).toMatch(/Mutex\(\$false, 'Global\\10bonds-credit-worker'\)/);
  });
  it("keeps the token encrypted and private, and removes the plain-text config", () => {
    const ps = read("install-service.ps1");
    expect(ps).toMatch(/ProtectedData\]::Protect/);
    expect(ps).toMatch(/icacls \$tokenFile \/inheritance:r/);
    expect(ps).toMatch(/Remove-Item -Force \$oldConfig/);
    for (const n of ["start-worker.bat", "install-autostart.bat", "run-worker.ps1"]) expect(read(n)).not.toMatch(/config\.txt|set \/p/i);
  });
  it("never downloads code at restart, never pulls a model, never opens Ollama to the network", () => {
    for (const n of ["worker.mjs", "run-worker.ps1", "start-worker.bat"]) {
      expect(read(n)).not.toMatch(/raw\.githubusercontent\.com/);
      expect(read(n)).not.toMatch(/ollama pull|\/api\/pull|ollama run/i);
    }
    expect(read("run-worker.ps1")).toContain("OLLAMA_HOST = '127.0.0.1:11434'");
    expect(read("install-service.ps1")).not.toMatch(/ollama pull|0\.0\.0\.0/i);
  });
  it("guards against a restart loop and keeps logs bounded", () => {
    const ps = read("run-worker.ps1");
    expect(ps).toMatch(/\$starts\.Count -ge 10/);
    expect(ps).toMatch(/\$MaxLogBytes = 5MB/);
    expect(ps).toMatch(/Test-WorkerCode/);
  });
});

describe("credit worker loop", () => {
  it("backs off with a cap and jitter", async () => {
    const w = await worker();
    expect(w.backoffMs(0, 1000, 60_000, () => 0.5)).toBe(1000);
    expect(w.backoffMs(3, 1000, 60_000, () => 0.5)).toBe(8000);
    expect(w.backoffMs(50, 1000, 60_000, () => 0.5)).toBe(60_000);
    expect(w.backoffMs(3, 1000, 60_000, () => 0)).toBe(6000);
    expect(w.backoffMs(3, 1000, 60_000, () => 1)).toBe(10_000);
  });
  it("claims only when Ollama answers and qwen3:8b is installed", async () => {
    const w = await worker();
    expect(await w.ollamaReady(async () => ({ models: [{ name: "qwen3:8b" }] }))).toBe("ok");
    expect(await w.ollamaReady(async () => ({ models: [{ name: "qwen3.5:2b" }] }))).toBe("model-missing");
    expect(await w.ollamaReady(async () => { throw new Error("ECONNREFUSED"); })).toBe("ollama-down");
  });
  it("sends a finished result again after a network error or 5xx, but not after a 4xx", async () => {
    const w = await worker();
    const noWait = async () => {};
    let n = 0;
    const res = await w.completeWithRetry(async () => { n++; if (n === 1) throw new Error("reset"); if (n === 2) return { status: 503 }; return { status: 200, ok: true }; }, 4, noWait);
    expect(res.status).toBe(200); expect(n).toBe(3);
    let m = 0;
    expect((await w.completeWithRetry(async () => { m++; return { status: 409 }; }, 4, noWait)).status).toBe(409);
    expect(m).toBe(1);
    await expect(w.completeWithRetry(async () => ({ status: 500 }), 2, noWait)).rejects.toThrow(/HTTP 500/);
  });
});

describe("worker alerts", () => {
  it("connected is not enough: the worker must be able to work and finish jobs", () => {
    expect(workerAlerts({ connected: true, stage: "idle", queued: 10, okLast6h: 3 })).toEqual([]);
    expect(workerAlerts({ connected: false, stage: "idle", queued: 10, okLast6h: 0 })).toHaveLength(2);
    expect(workerAlerts({ connected: true, stage: "model-missing", queued: 0, okLast6h: 0 })[0]).toMatch(/qwen3:8b/);
    expect(workerAlerts({ connected: true, stage: "ollama-down", queued: 0, okLast6h: 0 })[0]).toMatch(/Ollama/);
    expect(workerAlerts({ connected: true, stage: "extracting", queued: 5, okLast6h: 0 })[0]).toMatch(/none finished/);
  });
});

describe("worker remembers pages that answered not found (31 Dec 2026)", () => {
  it("skips a page for 7 days after a clear 404/410, then asks again; keeps the list bounded", async () => {
    const w = await worker();
    const t0 = Date.parse("2026-12-31T00:00:00Z");
    expect(w.isKnownMissing("https://acme.example/investors", t0)).toBe(false);
    w.rememberMissing("https://acme.example/investors", t0);
    expect(w.isKnownMissing("https://acme.example/investors", t0 + 6 * 86400e3)).toBe(true);
    expect(w.isKnownMissing("https://acme.example/investors", t0 + 8 * 86400e3)).toBe(false);
    expect(w.isKnownMissing("https://acme.example/investor-relations", t0)).toBe(false);     // only that exact page, never the host
    for (let i = 0; i < w.MISS_MAX + 50; i++) w.rememberMissing(`https://acme.example/p${i}`, t0 + 1000 + i);
    expect(w.isKnownMissing("https://acme.example/p0", t0 + 2000)).toBe(false);              // the oldest entries are dropped first
    expect(w.isKnownMissing(`https://acme.example/p${w.MISS_MAX + 49}`, t0 + 2000)).toBe(true);
  });
  it("only a 404/410 is remembered, and never on the public data APIs (source check)", () => {
    const src = read("worker.mjs");
    expect(src).toMatch(/\(r\.status === 404 \|\| r\.status === 410\) && !apiHost\) rememberMissing\(url\)/);
    expect(src).toContain("if (!apiHost && isKnownMissing(url))");
  });
});

describe("one-click Lenovo update (31 Dec 2026)", () => {
  const bat = read("update-worker.bat");
  const ps = read("update-worker.ps1");
  it("the .bat holds no secret and no worker code: it only fetches update-worker.ps1 from the repository and starts it as administrator", () => {
    expect(bat).toContain("https://raw.githubusercontent.com/1903978-prog/10bonds/main/scripts/credit-worker/update-worker.ps1");
    expect(bat).toMatch(/-Verb RunAs/);
    expect(bat).not.toMatch(/WORKER_TOKEN|password|secret\s*=|\.mjs|bge-m3|ollama pull/i);
    expect(bat).not.toMatch(/\b[A-Za-z0-9_\-]{40,}\b/);                       // no long key-like string
    expect(bat).not.toMatch(/config\.txt|set \/p/i);
  });
  it("downloads the installer and the pinned files, checks them against the pins in the downloaded installer BEFORE installing, then reinstalls, restarts and prints the version", () => {
    for (const n of ["install-service.ps1", "worker.mjs", "package.json", "run-worker.ps1"]) expect(ps).toContain(`'${n}'`);
    expect(ps.indexOf("Get-Sha (Join-Path $stage $name)")).toBeGreaterThan(-1);
    expect(ps.indexOf("Get-Sha (Join-Path $stage $name)")).toBeLessThan(ps.indexOf("& $installer"));
    expect(ps).toMatch(/Stop-Here "\$name does not match its SHA-256 pin/);
    expect(ps).toMatch(/api\/credit-worker\/status/);
    expect(ps).toMatch(/WORKER_VERSION/);
    expect(ps).toMatch(/#Requires -RunAsAdministrator/);
  });
  it("never pulls or names a model, never writes the token, never opens Ollama to the network, never runs a downloaded file before its pin check", () => {
    expect(ps).not.toMatch(/ollama|qwen|bge-m3|\/api\/pull|0\.0\.0\.0/i);
    expect(ps).not.toMatch(/token\.bin|WORKER_TOKEN|ProtectedData|Read-Host/);
    expect(ps.match(/& \$installer/g)).toHaveLength(1);
  });
  it("its pin pattern finds exactly the pins that the repository files hash to (the same check the update script performs on the downloaded files)", () => {
    const line = ps.match(/\$PinRegex = "(.*)"/)?.[1];
    expect(line).toBeTruthy();
    const installer = read("install-service.ps1");
    for (const n of ["worker.mjs", "package.json", "run-worker.ps1"]) {
      const re = new RegExp(line!.replace("{0}", n.replace(/[.]/g, "\\.")).replace("{{64}}", "{64}"));
      const sha = createHash("sha256").update(readFileSync(join(dir, n), "utf8").replace(/\r\n/g, "\n")).digest("hex");
      expect(installer.match(re)?.[1]).toBe(sha);
    }
  });
  it("stages every download in an administrator-only folder under ProgramData, never in the user-writable temp folder, and downloads only after elevation", () => {
    expect(ps).toMatch(/\$env:ProgramData '10bonds-update'/);
    expect(ps).toMatch(/icacls \$root \/inheritance:r \/grant:r '\*S-1-5-18:\(OI\)\(CI\)F' '\*S-1-5-32-544:\(OI\)\(CI\)F'/);
    expect(ps.indexOf("icacls $root")).toBeLessThan(ps.indexOf("Invoke-WebRequest"));
    expect(ps).not.toMatch(/\$env:TEMP|\$env:TMP|GetTempPath/i);
    expect(bat).toMatch(/%ProgramData%\\10bonds-update/);
    expect(bat).not.toMatch(/%TEMP%|%TMP%/i);
    expect(bat.indexOf("-Verb RunAs")).toBeLessThan(bat.indexOf("Invoke-WebRequest"));
    expect(bat.indexOf("icacls")).toBeLessThan(bat.indexOf("Invoke-WebRequest"));
  });
  it("says plainly that trust is whatever is on main (pins catch partial publishes, not a compromised main)", () => {
    expect(ps).toMatch(/do NOT protect against a compromised main/);
    expect(readFileSync(join(__dirname, "../docs/credit-research-pipeline-2026-12-31.md"), "utf8")).toMatch(/trust is whatever is on `main`/);
  });
});
