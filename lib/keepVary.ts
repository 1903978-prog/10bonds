import { ServerResponse } from "node:http";

// middleware.ts marks an anonymous public page "Vary: Cookie, Referer" next to its shared-cache header. Next.js's page handler then
// calls res.setHeader("Vary", <its own router headers>), which replaces ours (seen live, 01 Jan 2027). Without "Cookie" a browser may
// reuse the signed-out copy after sign-in. This keeps those two names once they are on a response; nothing else changes.
const KEEP = ["Cookie", "Referer"];
const names = (v: unknown) => [v].flat().filter((x) => x !== undefined).join(",").split(",").map((s) => s.trim()).filter(Boolean);
const PATCHED = Symbol.for("10bonds.keepVary");

export function keepVaryTokens(proto: ServerResponse = ServerResponse.prototype) {
  const target = proto as ServerResponse & { [PATCHED]?: true };
  if (Object.prototype.hasOwnProperty.call(target, PATCHED)) return;
  const set = target.setHeader;
  target.setHeader = function (this: ServerResponse, name: string, value: number | string | readonly string[]) {
    if (name.toLowerCase() === "vary") {
      const before = names(this.getHeader("vary")).map((s) => s.toLowerCase());
      const next = names(value);
      const has = new Set(next.map((s) => s.toLowerCase()));
      const lost = KEEP.filter((k) => before.includes(k.toLowerCase()) && !has.has(k.toLowerCase()));
      if (lost.length) return set.call(this, name, [...next, ...lost].join(", "));
    }
    return set.call(this, name, value);
  } as ServerResponse["setHeader"];
  target[PATCHED] = true;
}
