// ONE schedule for everything automatic (owner mandate, 02 Dec 2026): Monday 08:00 Asia/Bangkok (UTC+7, no daylight saving) = Monday 01:00 UTC.
// The cron line lives in .github/workflows/weekly-monday.yml (test: lib/weeklySchedule.test.ts keeps the two in step).
// Night window 00:00-08:00 Bangkok = 17:00-01:00 UTC: no automatic path and no inbound webhook touches the database then.
export const WEEKLY_CRON_UTC = "0 1 * * 1";
export const BANGKOK_OFFSET_HOURS = 7;
export const NIGHT_START_HOUR = 0;
export const NIGHT_END_HOUR = 8;

/** Hour of day (0-23) in Asia/Bangkok. */
export const bangkokHour = (d: Date): number => (d.getUTCHours() + BANGKOK_OFFSET_HOURS) % 24;

/** True from 00:00 until 08:00 Bangkok (the end is exclusive: 08:00 is open). */
export const isBangkokNight = (d: Date = new Date()): boolean => bangkokHour(d) < NIGHT_END_HOUR;

/** Seconds until 08:00 Bangkok, for Retry-After (at least 60). */
export function secondsUntilBangkokMorning(d: Date = new Date()): number {
  const into = ((bangkokHour(d) * 60 + d.getUTCMinutes()) * 60) + d.getUTCSeconds();
  return Math.max(60, NIGHT_END_HOUR * 3600 - into);
}
