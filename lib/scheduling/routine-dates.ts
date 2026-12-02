/**
 * Routine calendar date helpers — React port of OpenBot's
 * `@openbot/team-client/routine-calendar-dates`.
 *
 * A "CalendarDay" is a local-time date key (`YYYY-MM-DD`). All calendar math
 * happens on whole days so month grids and week rows are DST-safe.
 */

export type CalendarDay = string; // YYYY-MM-DD (local)

export function calendarDayOf(date: Date): CalendarDay {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Parse a day key into a local Date at midnight. */
export function calendarDayDate(day: CalendarDay): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function calendarDayOfKey(ms: number): CalendarDay {
  return calendarDayOf(new Date(ms));
}

/** The weekday of a day key (0=Sunday … 6=Saturday). */
export function calendarWeekdayOf(day: CalendarDay): number {
  return calendarDayDate(day).getDay();
}

export function addCalendarDays(day: CalendarDay, amount: number): CalendarDay {
  const date = calendarDayDate(day);
  date.setDate(date.getDate() + amount);
  return calendarDayOf(date);
}

export function addCalendarMonths(day: CalendarDay, amount: number): CalendarDay {
  const date = calendarDayDate(day);
  const dayOfMonth = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + amount);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(dayOfMonth, lastDay));
  return calendarDayOf(date);
}

export function calendarMonthStart(day: CalendarDay): CalendarDay {
  const date = calendarDayDate(day);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

/** The first day of the week containing `day`. */
export function calendarWeekStart(day: CalendarDay, weekStartsOn = 1): CalendarDay {
  const date = calendarDayDate(day);
  const shift = (date.getDay() - weekStartsOn + 7) % 7;
  return addCalendarDays(day, -shift);
}

/** `n` consecutive day keys starting at `start`. */
export function calendarDays(start: CalendarDay, count: number): CalendarDay[] {
  const days: CalendarDay[] = [];
  let cursor = start;
  for (let i = 0; i < count; i += 1) {
    days.push(cursor);
    cursor = addCalendarDays(cursor, 1);
  }
  return days;
}

export function calendarHourOf(ms: number): number {
  return new Date(ms).getHours();
}

export function calendarMinuteOf(ms: number): number {
  return new Date(ms).getMinutes();
}

/** All the weeks (7-day rows) that overlap the month of `anchor`. */
export function calendarMonthDays(anchor: CalendarDay, weekStartsOn = 1): CalendarDay[] {
  const next = addCalendarMonths(anchor, 1);
  const days: CalendarDay[] = [];
  let week = calendarWeekStart(calendarMonthStart(anchor), weekStartsOn);
  while (week < next) {
    days.push(...calendarDays(week, 7));
    week = addCalendarDays(week, 7);
  }
  return days;
}

export function dayLabel(day: CalendarDay, options: Intl.DateTimeFormatOptions): string {
  return calendarDayDate(day).toLocaleDateString(undefined, { timeZone: "UTC", ...options });
}

export function timeLabel(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Local time";
  } catch {
    return "Local time";
  }
}
