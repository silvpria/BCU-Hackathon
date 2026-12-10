import { CARE_HOME_TIMEZONE, type LocalTime } from "./config";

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

export interface LocalParts {
  date: string; // YYYY-MM-DD in care-home time
  minutes: number; // minutes since local midnight (fractional)
}

/** Convert a UTC epoch (ms) to the care home's local date and minute-of-day. */
export function toLocal(ms: number): LocalParts {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const minutes = Number(p.hour) * 60 + Number(p.minute) + Number(p.second) / 60;
  return { date: `${p.year}-${p.month}-${p.day}`, minutes };
}

export function hhmmToMinutes(t: LocalTime): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

/** Offset (ms) between UTC and care-home local time at instant `ms`. */
function offsetAt(ms: number): number {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** UTC epoch for a local date (YYYY-MM-DD) + minutes after local midnight. DST-safe. */
export function localToUtc(date: string, minutes: number): number {
  const [y, mo, d] = date.split("-").map(Number);
  const naive = Date.UTC(y, mo - 1, d) + minutes * 60_000;
  let guess = naive - offsetAt(naive);
  guess = naive - offsetAt(guess);
  return guess;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

const clockFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: CARE_HOME_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const clockSecFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: CARE_HOME_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export const fmtClock = (ms: number) => clockFmt.format(new Date(ms));
export const fmtClockSec = (ms: number) => clockSecFmt.format(new Date(ms));

export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}
