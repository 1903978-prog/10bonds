import { describe, expect, it } from "vitest";
import { MAX_KEYS, allow, blocked, clientIp, ipv6Prefix, record } from "./rateLimit";

describe("rateLimit", () => {
  it("a flood of new keys does not reset a lockout that keeps being hit", () => {
    const now = Date.now();
    for (let i = 0; i < 20; i++) record("loginfail:victim", now);
    expect(blocked("loginfail:victim", 20, 15 * 60_000, now)).toBe(true);
    for (let i = 0; i < MAX_KEYS + 50; i++) {
      allow(`flood:${i}`, 10, 15 * 60_000, now);
      if (i % 1000 === 0) blocked("loginfail:victim", 20, 15 * 60_000, now);
    }
    expect(blocked("loginfail:victim", 20, 15 * 60_000, now)).toBe(true);
  });
  it("limits by count", () => {
    for (let i = 0; i < 3; i++) expect(allow("t:a", 3)).toBe(true);
    expect(allow("t:a", 3)).toBe(false);
  });
  it("groups IPv6 by /64 and keeps IPv4", () => {
    expect(ipv6Prefix("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(ipv6Prefix("2001:db8::5")).toBe("2001:db8:0:0::/64");
    expect(ipv6Prefix("2001:0db8:0001:0002:0:0:0:9")).toBe("2001:db8:1:2::/64");
    expect(clientIp(new Request("https://x", { headers: { "fly-client-ip": "1.2.3.4" } }))).toBe("1.2.3.4");
    expect(clientIp(new Request("https://x", { headers: { "fly-client-ip": "2001:db8:1:2:3:4:5:6" } }))).toBe("2001:db8:1:2::/64");
    expect(clientIp(new Request("https://x", { headers: { "fly-client-ip": "::ffff:1.2.3.4" } }))).toBe("1.2.3.4");
    expect(clientIp(new Request("https://x", { headers: { "x-forwarded-for": "::ffff:5.6.7.8, 10.0.0.1" } }))).toBe("5.6.7.8");
  });
});
