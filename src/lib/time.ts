import { CARE_HOME_TIMEZONE, type LocalTime } from "./config";

// UK local time without calling Intl on every conversion: the UTC offset is looked up once per
// UTC hour (UK clock changes happen exactly on a UTC hour, 01:00 UTC), then plain arithmetic.
// A full day replay calls these hundreds of thousands of times.

const partsFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: CARE_HOME_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const HOUR = 3_600_000;
const offsetCache = new Map<number, number>();

/** Offset (ms) to add to UTC to get care-home local time, at instant `ms`. */
function offsetAt(ms: number): number {
  const bucket = Math.floor(ms / HOUR);
  let off = offsetCache.get(bucket);
  if (off === undefined) {
    const at = bucket * HOUR;
    const p = Object.fromEntries(partsFmt.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
    off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at;
    offsetCache.set(bucket, off);
  }
  return off;
}

export interface LocalParts {
  date: string; // YYYY-MM-DD in care-home time
  minutes: number; // minutes since local midnight (fractional)
}

const pad = (n: number) => (n < 10 ? "0" + n : String(n));

/** Convert a UTC epoch (ms) to the care home's local date and minute-of-day. */
export function toLocal(ms: number): LocalParts {
  const d = new Date(ms + offsetAt(ms));
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60 + d.getUTCMilliseconds() / 60000,
  };
}

export function hhmmToMinutes(t: LocalTime): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

const utcCache = new Map<string, number>();
/** UTC epoch for a local date (YYYY-MM-DD) + minutes after local midnight. DST-safe. */
export function localToUtc(date: string, minutes: number): number {
  const key = date + "|" + minutes;
  const hit = utcCache.get(key);
  if (hit !== undefined) return hit;
  const [y, mo, d] = date.split("-").map(Number);
  const naive = Date.UTC(y, mo - 1, d) + minutes * 60_000;
  let guess = naive - offsetAt(naive);
  guess = naive - offsetAt(guess);
  if (utcCache.size > 5000) utcCache.clear();
  utcCache.set(key, guess);
  return guess;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function fmtClock(ms: number): string {
  const d = new Date(ms + offsetAt(ms));
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function fmtClockSec(ms: number): string {
  const d = new Date(ms + offsetAt(ms));
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

/** UTC timestamp in the brief's format: whole seconds, ending in Z. */
export const isoUtc = (ms: number) => new Date(Math.floor(ms / 1000) * 1000).toISOString().replace(".000Z", "Z");

export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}
