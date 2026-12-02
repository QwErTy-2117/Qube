/**
 * Routine schedules — React/TS port of OpenBot's `RoutineSchedule` contract
 * (packages/contracts/src/ipc-routines.ts), trimmed to the kinds the Qube
 * scheduling surface uses. Recurring schedules materialize into concrete
 * runs; `once` schedules fire a single time.
 */

import {
  addCalendarDays,
  calendarDayDate,
  calendarDayOfKey,
  calendarWeekdayOf,
  type CalendarDay,
} from "./routine-dates";

export type RoutineIntervalUnit = "minutes" | "hours" | "days";

export type RoutineSchedule =
  | { kind: "hourly"; minute: number }
  | { kind: "daily"; time: string }
  | { kind: "weekdays"; time: string }
  | { kind: "weekly"; weekday: number; time: string }
  | { kind: "monthly"; day: number; time: string }
  | { kind: "interval"; amount: number; unit: RoutineIntervalUnit; anchorAt: string }
  | { kind: "once"; date: string; time: string };

export type RoutineStatus = "active" | "paused";
export type RoutineRunStatus = "active" | "completed" | "failed" | "paused";

export function isRoutineTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isRoutineSchedule(value: unknown): value is RoutineSchedule {
  if (!value || typeof value !== "object" || typeof (value as any).kind !== "string") return false;
  const s = value as any;
  switch (s.kind) {
    case "hourly":
      return Number.isInteger(s.minute) && s.minute >= 0 && s.minute <= 59;
    case "daily":
    case "weekdays":
      return isRoutineTime(s.time);
    case "weekly":
      return Number.isInteger(s.weekday) && s.weekday >= 0 && s.weekday <= 6 && isRoutineTime(s.time);
    case "monthly":
      return Number.isInteger(s.day) && s.day >= 1 && s.day <= 31 && isRoutineTime(s.time);
    case "interval":
      return (
        Number.isInteger(s.amount) &&
        s.amount >= 1 &&
        ["minutes", "hours", "days"].includes(s.unit) &&
        typeof s.anchorAt === "string" &&
        !Number.isNaN(Date.parse(s.anchorAt))
      );
    case "once":
      return typeof s.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.date) && isRoutineTime(s.time);
    default:
      return false;
  }
}

function timeMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function atTime(day: CalendarDay, time: string): number {
  const [h, m] = time.split(":").map(Number);
  return calendarDayDate(day).getTime() + ((h ?? 0) * 60 + (m ?? 0)) * 60_000;
}

/**
 * The next occurrence of `schedule` strictly after `after` (ms epoch), or
 * null when the schedule can never fire again. Bounded search so broken
 * schedules can't loop forever.
 */
export function routineNextRunAt(schedule: RoutineSchedule, after: number): number | null {
  const startDay = calendarDayOfKey(after);
  switch (schedule.kind) {
    case "once": {
      const at = atTime(schedule.date, schedule.time);
      return at > after ? at : null;
    }
    case "daily":
    case "weekdays": {
      for (let i = 0; i < 15; i += 1) {
        const day = addCalendarDays(startDay, i);
        if (schedule.kind === "weekdays") {
          const weekday = calendarWeekdayOf(day);
          if (weekday === 0 || weekday === 6) continue;
        }
        const at = atTime(day, schedule.time);
        if (at > after) return at;
      }
      return null;
    }
    case "weekly": {
      for (let i = 0; i < 15; i += 1) {
        const day = addCalendarDays(startDay, i);
        if (calendarWeekdayOf(day) !== schedule.weekday) continue;
        const at = atTime(day, schedule.time);
        if (at > after) return at;
      }
      return null;
    }
    case "monthly": {
      for (let i = 0; i < 93; i += 1) {
        const day = addCalendarDays(startDay, i);
        const date = calendarDayDate(day);
        if (date.getDate() !== schedule.day) continue;
        const at = atTime(day, schedule.time);
        if (at > after) return at;
      }
      return null;
    }
    case "hourly": {
      const base = new Date(after);
      const next = new Date(base.getFullYear(), base.getMonth(), base.getDate(), base.getHours(), schedule.minute, 0, 0);
      let at = next.getTime() > after ? next.getTime() : next.getTime() + 3_600_000;
      // Catch the "minute already passed this hour" wrap.
      if (at <= after) at += 3_600_000;
      return at;
    }
    case "interval": {
      const step =
        schedule.unit === "minutes"
          ? schedule.amount * 60_000
          : schedule.unit === "hours"
            ? schedule.amount * 3_600_000
            : schedule.amount * 86_400_000;
      const anchor = Date.parse(schedule.anchorAt);
      if (!Number.isFinite(anchor) || step <= 0) return null;
      const past = Math.max(anchor, after + 1);
      const occurrences = Math.ceil((past - anchor) / step);
      return anchor + occurrences * step;
    }
    default:
      return null;
  }
}

/**
 * Every occurrence of `schedule` inside [fromMs, toMs]. Used by the runs API
 * to materialize the calendar for the visible range.
 */
export function materializeOccurrences(schedule: RoutineSchedule, fromMs: number, toMs: number): number[] {
  const out: number[] = [];
  if (schedule.kind === "once") {
    const at = atTime(schedule.date, schedule.time);
    return at >= fromMs && at <= toMs ? [at] : [];
  }
  let cursor = fromMs;
  for (let guard = 0; guard < 2000; guard += 1) {
    const next = routineNextRunAt(schedule, cursor - 1);
    if (next == null || next > toMs) break;
    out.push(next);
    cursor = next + 1;
    if (out.length >= 500) break;
  }
  return out;
}

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Human one-line summary, e.g. "Every day at 09:00" / "Mondays at 14:00". */
export function routineScheduleSummary(schedule: RoutineSchedule): string {
  const time = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return new Date(2000, 0, 1, h ?? 0, m ?? 0).toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
  };
  switch (schedule.kind) {
    case "once":
      return `${calendarDayDate(schedule.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })} at ${time(schedule.time)}`;
    case "hourly":
      return schedule.minute === 0 ? "Every hour" : `Every hour at :${String(schedule.minute).padStart(2, "0")}`;
    case "daily":
      return `Every day at ${time(schedule.time)}`;
    case "weekdays":
      return `Weekdays at ${time(schedule.time)}`;
    case "weekly":
      return `${WEEKDAY_SHORT[schedule.weekday] ?? "Weekly"} at ${time(schedule.time)}`;
    case "monthly":
      return `Monthly on day ${schedule.day} at ${time(schedule.time)}`;
    case "interval": {
      const unit = schedule.amount === 1 ? schedule.unit.replace(/s$/, "") : schedule.unit;
      return `Every ${schedule.amount} ${unit}`;
    }
    default:
      return "Custom schedule";
  }
}

export function timeMinutesOf(time: string): number {
  return timeMinutes(time);
}
