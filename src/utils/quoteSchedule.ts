/**
 * Requested schedule for a custom quote request: a calendar date and an exact preferred start time.
 * Pure (no React), unit tested. This is the customer's REQUEST only: nothing here reserves a slot;
 * the worker reviews the request and sends an itemized quote first.
 *
 * Dates are plain "YYYY-MM-DD" strings on the Pakistan calendar (the app's and backend's timezone),
 * never Date -> toISOString(), which shifts the day for early-morning requests (UTC is 5 h behind).
 */
import { getPKTTodayDateString } from './timezone';

/** How far ahead a customer may ask for (same limit the old calendar used). */
export const QUOTE_MAX_MONTHS_AHEAD = 2;
/** Minutes the requested start time must be ahead of "now" when the date is today. */
export const QUOTE_MIN_LEAD_MINUTES = 30;
export const MINUTE_STEP = 5;

export interface PreferredTime {
  /** 1..12 */
  hour12: number;
  /** 0..55, step 5 */
  minute: number;
  period: 'AM' | 'PM';
}

export interface CalendarCell {
  day: number;
  date: string; // YYYY-MM-DD
  isPast: boolean;
  isToday: boolean;
  isTooFar: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

export const toDateString = (y: number, monthIndex: number, d: number) => `${y}-${pad(monthIndex + 1)}-${pad(d)}`;

export function pktToday(now: Date = new Date()): string {
  return getPKTTodayDateString(now);
}

/** Minutes since midnight on the Pakistan clock. */
export function pktMinutesNow(now: Date = new Date()): number {
  const pkt = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  return pkt.getUTCHours() * 60 + pkt.getUTCMinutes();
}

/** Last selectable date: today + QUOTE_MAX_MONTHS_AHEAD months (YYYY-MM-DD). */
export function maxQuoteDate(today: string): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + QUOTE_MAX_MONTHS_AHEAD, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return toDateString(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, lastDay));
}

/** Month grid (Sunday first): leading nulls, then one cell per day. */
export function buildMonthGrid(year: number, monthIndex: number, today: string): (CalendarCell | null)[] {
  const first = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const max = maxQuoteDate(today);
  const cells: (CalendarCell | null)[] = Array.from({ length: first }, () => null);
  for (let d = 1; d <= days; d++) {
    const date = toDateString(year, monthIndex, d);
    cells.push({ day: d, date, isPast: date < today, isToday: date === today, isTooFar: date > max });
  }
  return cells;
}

export function to24hMinutes(t: PreferredTime): number {
  const h = (t.hour12 % 12) + (t.period === 'PM' ? 12 : 0);
  return h * 60 + t.minute;
}

/** "9:30 AM": what is shown, sent (preferred_time_slot) and displayed to the worker as-is. */
export function formatPreferredTime(t: PreferredTime): string {
  return `${t.hour12}:${pad(t.minute)} ${t.period}`;
}

/** "Thu, 27 Nov 2026" from "2026-11-27" (no timezone conversion). */
export function formatQuoteDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  const month = dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  return `${weekday}, ${d} ${month} ${y}`;
}

/** Is this time too early to request on `date`? Only today has a lower bound. */
export function isTimeInPast(date: string | null, t: PreferredTime, now: Date = new Date()): boolean {
  if (!date || date !== pktToday(now)) return false;
  return to24hMinutes(t) < pktMinutesNow(now) + QUOTE_MIN_LEAD_MINUTES;
}

/** Validation for submit. Returns a customer-facing message, or null when the schedule is fine. */
export function validateQuoteSchedule(
  date: string | null,
  time: PreferredTime | null,
  now: Date = new Date(),
): { field: 'date' | 'time'; message: string } | null {
  const today = pktToday(now);
  if (!date) return { field: 'date', message: 'Please choose a date.' };
  if (date < today) return { field: 'date', message: 'This date has passed. Please choose another date.' };
  if (date > maxQuoteDate(today)) return { field: 'date', message: 'Please choose a date within the next 2 months.' };
  if (time && isTimeInPast(date, time, now)) {
    return { field: 'time', message: `For today, choose a time at least ${QUOTE_MIN_LEAD_MINUTES} minutes from now.` };
  }
  return null;
}
