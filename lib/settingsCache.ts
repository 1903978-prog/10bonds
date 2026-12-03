/**
 * app.settings values kept in memory for 10 minutes (Livio, 03 Dec 2026, Neon cost target). The public site gets 15-25 requests a minute around the clock and
 * almost every page reads a setting (promo, flags), so the database never went to sleep. A value written through setSetting is updated here at once; a value
 * written by something else (a script, a release job) is seen at most 10 minutes later. Pure: the reader and the clock are passed in, so it is tested without a database.
 */
export const SETTINGS_TTL_MS = 10 * 60_000;

export function makeSettingsCache(read: (key: string) => Promise<string | null>, now: () => number = Date.now, ttlMs = SETTINGS_TTL_MS) {
  const seen = new Map<string, { at: number; value: string | null }>();
  return {
    async get(key: string): Promise<string | null> {
      const hit = seen.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.value;
      const value = await read(key);
      seen.set(key, { at: now(), value });
      return value;
    },
    put(key: string, value: string | null) { seen.set(key, { at: now(), value }); },
    clear() { seen.clear(); },
  };
}
