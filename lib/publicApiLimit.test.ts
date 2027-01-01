import { describe, expect, it } from "vitest";
import { publicApiLimited } from "./publicApiLimit";

const req = (ip: string) => new Request("https://x.test/api/x", { headers: { "fly-client-ip": ip } });

describe("publicApiLimited", () => {
  it("lets requests through up to the cap, then answers 429 with Retry-After", async () => {
    for (let i = 0; i < 3; i++) expect(publicApiLimited(req("203.0.113.7"), "t1", 3)).toBeNull();
    const r = publicApiLimited(req("203.0.113.7"), "t1", 3);
    expect(r?.status).toBe(429);
    expect(r?.headers.get("Retry-After")).toBe("10");
    expect(r?.headers.get("Cache-Control")).toBe("no-store");
  });
  it("counts each route and each address on its own", () => {
    for (let i = 0; i < 2; i++) publicApiLimited(req("203.0.113.8"), "t2", 2);
    expect(publicApiLimited(req("203.0.113.8"), "t2", 2)?.status).toBe(429);
    expect(publicApiLimited(req("203.0.113.8"), "t3", 2)).toBeNull();
    expect(publicApiLimited(req("203.0.113.9"), "t2", 2)).toBeNull();
  });
});
