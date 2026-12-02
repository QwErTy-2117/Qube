"use client";

/**
 * RoutineCalendar — React port of OpenBot's scheduling surface
 * (packages/ui/src/features/conversation/RoutineCalendar*.tsx).
 *
 * Day / week / month views over routine runs, an Upcoming list, click /
 * right-click a day to create a routine at that slot, click a run to edit /
 * pause / delete it, and the animated empty state that samples runs onto a
 * ghost month board. Routines execute as headless secondary sessions.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Popover } from "radix-ui";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CirclePauseIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import {
  addCalendarDays,
  addCalendarMonths,
  calendarDayDate,
  calendarDayOf,
  calendarHourOf,
  calendarMonthDays,
  calendarMonthStart,
  calendarDays,
  calendarWeekStart,
  calendarWeekdayOf,
  dayLabel,
  localTimeZone,
  timeLabel,
  type CalendarDay,
} from "@/lib/scheduling/routine-dates";
import {
  routineScheduleSummary,
  type RoutineSchedule,
} from "@/lib/scheduling/routine-schedule";

export type RoutineCalendarStatus = "active" | "paused" | "failed" | "completed";
export type RoutineCalendarView = "day" | "week" | "month";

export interface CalendarRoutine {
  id: string;
  name: string;
  instruction: string;
  schedule: RoutineSchedule;
  status: "active" | "paused";
}

export interface CalendarRun {
  id: string;
  routineId: string;
  at: number;
  status: RoutineCalendarStatus;
  note?: string;
}

interface CalendarEntry {
  run: CalendarRun;
  routine: CalendarRoutine;
}

const DAY_CELL_LIMIT: Record<"week" | "month", number> = { week: 4, month: 3 };
const UPCOMING_LIMIT = 6;
const SAMPLE_RUNS = [
  { name: "Pipeline report", time: "17:30", row: 0, column: 3, note: "Up 12% this week" },
  { name: "Morning briefing", time: "07:00", row: 2, column: 0, note: "3 meetings today" },
  { name: "Inbox triage", time: "09:00", row: 2, column: 6, note: "Quiet day" },
  { name: "Lead follow-up", time: "14:00", row: 4, column: 1, note: "Deal closing" },
  { name: "Inbox triage", time: "09:00", row: 0, column: 6, note: "Inbox zero" },
  { name: "Paper digest", time: "08:30", row: 3, column: 0, note: "2 new papers" },
  { name: "Lead follow-up", time: "14:00", row: 1, column: 1, note: "Replies drafted" },
];
const STEP_MS = 2200;
const LIFE = 3;

const WEEKDAY_SHORT = (day: CalendarDay) => dayLabel(day, { weekday: "short" });

function hhmm(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Draft kind — the user-facing frequency chips (OpenBot's draft kinds). */
type DraftKind = "once" | "hourly" | "daily" | "weekly" | "monthly";

interface ScheduleDraft {
  kind: DraftKind;
  onceDate: string;
  time: string;
  weekday: number;
  monthDay: number;
  everyHours: number;
}

function defaultDraft(): ScheduleDraft {
  return {
    kind: "weekly",
    onceDate: calendarDayOf(new Date()),
    time: "09:00",
    weekday: 1,
    monthDay: 1,
    everyHours: 2,
  };
}

function draftToSchedule(draft: ScheduleDraft): RoutineSchedule {
  switch (draft.kind) {
    case "once":
      return { kind: "once", date: draft.onceDate, time: draft.time };
    case "hourly":
      return { kind: "interval", amount: draft.everyHours, unit: "hours", anchorAt: new Date().toISOString() };
    case "daily":
      return { kind: "daily", time: draft.time };
    case "weekly":
      return { kind: "weekly", weekday: draft.weekday, time: draft.time };
    case "monthly":
      return { kind: "monthly", day: draft.monthDay, time: draft.time };
  }
}

function scheduleToDraft(schedule: RoutineSchedule): ScheduleDraft {
  const base = defaultDraft();
  switch (schedule.kind) {
    case "once":
      return { ...base, kind: "once", onceDate: schedule.date, time: schedule.time };
    case "daily":
      return { ...base, kind: "daily", time: schedule.time };
    case "weekdays":
      return { ...base, kind: "daily", time: schedule.time };
    case "weekly":
      return { ...base, kind: "weekly", weekday: schedule.weekday, time: schedule.time };
    case "monthly":
      return { ...base, kind: "monthly", monthDay: schedule.day, time: schedule.time };
    case "interval":
      return {
        ...base,
        kind: "hourly",
        everyHours: schedule.unit === "hours" ? Math.max(1, schedule.amount) : 2,
        time: schedule.unit === "minutes" ? base.time : base.time,
      };
    case "hourly":
      return { ...base, kind: "hourly" };
  }
}

const KIND_LABEL: Record<DraftKind, string> = {
  once: "Once",
  hourly: "Hourly",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/* ------------------------------------------------------------------ */
/* Status mark                                                         */
/* ------------------------------------------------------------------ */

export const RoutineStatusMark: FC<{ status: RoutineCalendarStatus }> = ({ status }) => (
  <span
    aria-hidden
    className="flex size-4 shrink-0 items-center justify-center rounded-full"
    style={{
      background:
        status === "completed"
          ? "color-mix(in srgb, var(--qube-success) 18%, transparent)"
          : status === "failed"
            ? "color-mix(in srgb, var(--qube-danger) 18%, transparent)"
            : status === "paused"
              ? "color-mix(in srgb, var(--openbot-warning) 18%, transparent)"
              : "color-mix(in srgb, var(--qube-accent) 18%, transparent)",
      color:
        status === "completed"
          ? "var(--qube-success)"
          : status === "failed"
            ? "var(--qube-danger)"
            : status === "paused"
              ? "var(--openbot-warning)"
              : "var(--qube-accent)",
    }}
  >
    {status === "completed" ? (
      <CheckIcon className="size-2.5" />
    ) : status === "failed" ? (
      <XIcon className="size-2.5" />
    ) : status === "paused" ? (
      <CirclePauseIcon className="size-2.5" />
    ) : (
      <span className="size-1.5 rounded-full bg-current" />
    )}
  </span>
);

const statusColor = (status: RoutineCalendarStatus): string =>
  status === "completed"
    ? "var(--qube-success)"
    : status === "failed"
      ? "var(--qube-danger)"
      : status === "paused"
        ? "var(--openbot-warning)"
        : "var(--qube-accent)";

/* ------------------------------------------------------------------ */
/* Schedule picker (chip phrase, like OpenBot's RoutineSchedulePicker) */
/* ------------------------------------------------------------------ */

const chipClass =
  "inline-flex h-7 items-center gap-1 rounded-full border border-[var(--openbot-border)] bg-[var(--openbot-bg-surface)] px-2.5 text-xs font-medium text-[var(--qube-text)] transition hover:border-[var(--openbot-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--qube-accent)]/40";

const SchedulePicker: FC<{
  draft: ScheduleDraft;
  onChange: (next: ScheduleDraft) => void;
}> = ({ draft, onChange }) => {
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Schedule">
      <select
        aria-label="Frequency"
        value={draft.kind}
        onChange={(e) => onChange({ ...draft, kind: e.target.value as DraftKind })}
        className={chipClass}
      >
        {(Object.keys(KIND_LABEL) as DraftKind[]).map((k) => (
          <option key={k} value={k}>
            {KIND_LABEL[k]}
          </option>
        ))}
      </select>

      {draft.kind === "once" && (
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--qube-text-muted)]">
          on
          <input
            type="date"
            aria-label="Date"
            value={draft.onceDate}
            onChange={(e) => onChange({ ...draft, onceDate: e.target.value })}
            className={chipClass}
          />
        </span>
      )}

      {draft.kind === "hourly" && (
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--qube-text-muted)]">
          every
          <select
            aria-label="Every N hours"
            value={String(draft.everyHours)}
            onChange={(e) => onChange({ ...draft, everyHours: Number(e.target.value) })}
            className={chipClass}
          >
            {[1, 2, 3, 4, 6, 8, 12].map((h) => (
              <option key={h} value={h}>
                {h}h
              </option>
            ))}
          </select>
        </span>
      )}

      {draft.kind === "weekly" && (
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--qube-text-muted)]">
          on
          <select
            aria-label="Weekday"
            value={String(draft.weekday)}
            onChange={(e) => onChange({ ...draft, weekday: Number(e.target.value) })}
            className={chipClass}
          >
            {WEEKDAY_LABELS.map((label, index) => (
              <option key={label} value={index}>
                {label}
              </option>
            ))}
          </select>
        </span>
      )}

      {draft.kind === "monthly" && (
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--qube-text-muted)]">
          on day
          <select
            aria-label="Day of month"
            value={String(draft.monthDay)}
            onChange={(e) => onChange({ ...draft, monthDay: Number(e.target.value) })}
            className={chipClass}
          >
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </span>
      )}

      {draft.kind !== "hourly" && (
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--qube-text-muted)]">
          at
          <input
            type="time"
            aria-label="Time"
            value={draft.time}
            onChange={(e) => onChange({ ...draft, time: e.target.value || "09:00" })}
            className={chipClass}
          />
        </span>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Create / edit card                                                  */
/* ------------------------------------------------------------------ */

interface CardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Anchor element for the popover; undefined = centered dialog behaviour. */
  anchor?: HTMLElement | null;
  initialName?: string;
  initialInstruction?: string;
  initialDraft: ScheduleDraft;
  initialStatus?: "active" | "paused";
  /** When set, the card edits an existing routine. */
  routineId?: string;
  onSaved: () => void;
}

const RoutineCard: FC<CardProps> = ({
  open,
  onOpenChange,
  anchor,
  initialName = "",
  initialInstruction = "",
  initialDraft,
  initialStatus = "active",
  routineId,
  onSaved,
}) => {
  const [name, setName] = useState(initialName);
  const [instruction, setInstruction] = useState(initialInstruction);
  const [draft, setDraft] = useState<ScheduleDraft>(initialDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (open) {
      setName(initialName);
      setInstruction(initialInstruction);
      setDraft(initialDraft);
      setShowErrors(false);
      setError(null);
    }
  }, [open, initialName, initialInstruction, initialDraft]);

  const valid = name.trim().length > 0 && instruction.trim().length > 0;
  const summary = useMemo(() => {
    try {
      return routineScheduleSummary(draftToSchedule(draft));
    } catch {
      return "";
    }
  }, [draft]);

  const save = async () => {
    if (saving) return;
    if (!valid) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const schedule = draftToSchedule(draft);
      const res = await fetch(routineId ? `/api/routines/${routineId}` : "/api/routines", {
        method: routineId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          routineId
            ? { name: name.trim(), instruction: instruction.trim(), schedule }
            : { name: name.trim(), instruction: instruction.trim(), schedule },
        ),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Failed to save (${res.status})`);
      }
      onSaved();
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const togglePause = async () => {
    if (!routineId) return;
    setSaving(true);
    try {
      await fetch(`/api/routines/${routineId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: initialStatus === "active" ? "paused" : "active" }),
      });
      onSaved();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!routineId) return;
    setSaving(true);
    try {
      await fetch(`/api/routines/${routineId}`, { method: "DELETE" });
      onSaved();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const content = (
    <div className="w-[320px] max-w-[calc(100vw-32px)] rounded-[var(--openbot-radius-card)] border border-[var(--openbot-border)] bg-[var(--openbot-bg-surface)] p-3.5 shadow-[0_16px_40px_rgba(0,0,0,0.25)]">
      <div className="mb-2.5 flex items-center justify-between">
        <p className="text-sm font-semibold text-[var(--qube-text)]">
          {routineId ? "Edit routine" : "New routine"}
        </p>
        <button
          onClick={() => onOpenChange(false)}
          aria-label="Close"
          className="flex size-6 items-center justify-center rounded-md text-[var(--qube-text-muted)] transition hover:bg-[var(--qube-control-hover)] hover:text-[var(--qube-text)]"
        >
          <XIcon className="size-3.5" />
        </button>
      </div>

      <label className="mb-2.5 block">
        <span className="mb-1 block text-[11px] font-medium text-[var(--qube-text-muted)]">Name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Morning briefing"
          aria-invalid={showErrors && !name.trim()}
          className="h-8 w-full rounded-lg border border-[var(--openbot-border)] bg-transparent px-2.5 text-xs text-[var(--qube-text)] outline-none transition placeholder:text-[var(--qube-text-muted)]/60 focus:border-[var(--openbot-border-strong)] aria-invalid:border-[var(--qube-danger)]"
        />
        {showErrors && !name.trim() && (
          <span className="mt-0.5 block text-[10px] text-[var(--qube-danger)]">Name is required</span>
        )}
      </label>

      <div className="mb-2.5">
        <span className="mb-1 block text-[11px] font-medium text-[var(--qube-text-muted)]">When to run</span>
        <SchedulePicker draft={draft} onChange={setDraft} />
        {summary && <p className="mt-1 text-[10px] text-[var(--qube-text-muted)]">{summary}</p>}
      </div>

      <label className="mb-1 block">
        <span className="mb-1 block text-[11px] font-medium text-[var(--qube-text-muted)]">Instruction</span>
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={3}
          placeholder="What should Qube do each time this runs?"
          aria-invalid={showErrors && !instruction.trim()}
          className="w-full resize-none rounded-lg border border-[var(--openbot-border)] bg-transparent px-2.5 py-2 text-xs leading-relaxed text-[var(--qube-text)] outline-none transition placeholder:text-[var(--qube-text-muted)]/60 focus:border-[var(--openbot-border-strong)] aria-invalid:border-[var(--qube-danger)]"
        />
        {showErrors && !instruction.trim() && (
          <span className="mt-0.5 block text-[10px] text-[var(--qube-danger)]">Instruction is required</span>
        )}
      </label>

      {error && (
        <p role="alert" className="mb-1 text-[11px] text-[var(--qube-danger)]">
          {error}
        </p>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-2">
        {routineId ? (
          <button
            onClick={remove}
            disabled={saving}
            className="rounded-full px-2.5 py-1.5 text-xs font-medium text-[var(--qube-danger)] transition hover:bg-[color-mix(in_srgb,var(--qube-danger)_12%,transparent)] disabled:opacity-50"
          >
            Delete
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-1.5">
          {routineId && (
            <button
              onClick={togglePause}
              disabled={saving}
              className="rounded-full border border-[var(--openbot-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--qube-text)] transition hover:border-[var(--openbot-border-strong)] disabled:opacity-50"
            >
              {initialStatus === "active" ? "Pause" : "Resume"}
            </button>
          )}
          <button
            onClick={save}
            disabled={saving}
            className="rounded-full bg-[var(--qube-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
          >
            {saving ? "Saving…" : routineId ? "Save" : "Create"}
          </button>
        </div>
      </div>
    </div>
  );

  if (anchor) {
    return (
      <Popover.Root open={open} onOpenChange={onOpenChange}>
        <Popover.Anchor virtualRef={{ current: anchor }} />
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={8}
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="z-50 outline-none"
          >
            {content}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    );
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/25 pt-20"
      onClick={() => onOpenChange(false)}
    >
      <div onClick={(e) => e.stopPropagation()}>{content}</div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Empty state (OpenBot's animated sample board)                       */
/* ------------------------------------------------------------------ */

const EmptyBoard: FC<{ anchorDay: CalendarDay; step: number; onSample: (name: string, time: string) => void }> = ({
  anchorDay,
  step,
  onSample,
}) => {
  const days = useMemo(() => calendarMonthDays(anchorDay, 1), [anchorDay]);
  const monthStart = calendarMonthStart(anchorDay);
  const rows = Math.max(1, Math.ceil(days.length / 7));
  const shown = [];
  for (let i = Math.max(0, step - LIFE + 1); i <= step; i += 1) {
    const run = SAMPLE_RUNS[i % SAMPLE_RUNS.length];
    if (run) shown.push({ key: i, run, slot: i % LIFE });
  }
  return (
    <div className="pointer-events-none relative mx-auto w-full max-w-md select-none" aria-hidden>
      <ol className="grid grid-cols-7 gap-1">
        {days.map((day) => (
          <li
            key={day}
            className="flex h-9 items-start justify-start rounded-md border border-[var(--openbot-border)]/60 px-1 pt-0.5 text-[10px] text-[var(--qube-text-muted)]/70"
            data-today={day === calendarDayOf(new Date()) || undefined}
            data-outside={calendarMonthStart(day) !== monthStart || undefined}
            style={
              day === calendarDayOf(new Date())
                ? { borderColor: "color-mix(in srgb, var(--qube-accent) 45%, transparent)", color: "var(--qube-accent)" }
                : calendarMonthStart(day) !== monthStart
                  ? { opacity: 0.35 }
                  : undefined
            }
          >
            {dayLabel(day, { day: "numeric" })}
          </li>
        ))}
      </ol>
      <div className="relative h-0">
        <AnimatePresence>
          {shown.map(({ key, run, slot }) => {
            const row = run.row % rows;
            const day = days[row * 7 + run.column];
            if (!day) return null;
            const cellIndex = row * 7 + run.column;
            const cellW = 100 / 7;
            return (
              <motion.button
                key={key}
                type="button"
                onClick={() => onSample(run.name, run.time)}
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{
                  opacity: [0, 1, 1, 0],
                  y: [-6, 0, 0, -4],
                  scale: [0.96, 1, 1, 0.96],
                }}
                exit={{ opacity: 0 }}
                transition={{ duration: STEP_MS / 1000, times: [0, 0.15, 0.85, 1], ease: "easeOut" }}
                className="absolute z-10 flex w-36 -translate-x-1/2 cursor-pointer flex-col gap-1 rounded-lg border border-[var(--openbot-border)] bg-[var(--openbot-bg-surface)] p-2 text-left shadow-[0_8px_20px_rgba(0,0,0,0.25)]"
                style={{
                  left: `${(cellIndex % 7) * cellW + cellW / 2}%`,
                  top: `${Math.floor(cellIndex / 7) * 40 + 44 + slot * 6}px`,
                  pointerEvents: "auto",
                }}
              >
                <span className="flex items-center gap-1.5 text-[10px] text-[var(--qube-text-muted)]">
                  <RoutineStatusMark status="completed" />
                  {dayLabel(day, { weekday: "short", month: "short", day: "numeric" })}
                  <span className="ml-auto font-medium text-[var(--qube-text)]">{run.time}</span>
                </span>
                <span className="truncate text-[11px] font-semibold text-[var(--qube-text)]">{run.name}</span>
                <span className="truncate font-serif text-[10px] italic text-[var(--qube-text-muted)]">{run.note}</span>
              </motion.button>
            );
          })}
        </AnimatePresence>
      </div>
      {/* Reserve vertical room so the pitch text doesn't collide with samples */}
      <div className="h-24" />
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Main calendar                                                       */
/* ------------------------------------------------------------------ */

export function RoutineCalendar() {
  const [view, setView] = useState<RoutineCalendarView>("week");
  const [anchor, setAnchor] = useState<CalendarDay>(() => calendarDayOf(new Date()));
  const [routines, setRoutines] = useState<CalendarRoutine[]>([]);
  const [runs, setRuns] = useState<CalendarRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [cardOpen, setCardOpen] = useState(false);
  const [cardAnchor, setCardAnchor] = useState<HTMLElement | null>(null);
  const [cardInitial, setCardInitial] = useState<{ routine?: CalendarRoutine; draft: ScheduleDraft }>({
    draft: defaultDraft(),
  });
  const cardAnchorRef = useRef<HTMLElement | null>(null);
  const today = calendarDayOf(new Date());

  const daysFor = useCallback((a: CalendarDay, v: RoutineCalendarView): CalendarDay[] => {
    if (v === "day") return [a];
    if (v === "week") return calendarDays(calendarWeekStart(a, 1), 7);
    return calendarMonthDays(a, 1);
  }, []);

  const visibleDays = useMemo(() => daysFor(anchor, view), [anchor, view, daysFor]);

  const range = useMemo(() => {
    const days = daysFor(anchor, view);
    const first = days[0] ?? anchor;
    const last = days[days.length - 1] ?? anchor;
    const from = calendarDayDate(first).getTime();
    const to = calendarDayDate(last).getTime() + 86_400_000;
    return { from, to };
  }, [anchor, view, daysFor]);

  const fetchData = useCallback(async () => {
    try {
      const [rRes, runRes] = await Promise.all([
        fetch("/api/routines"),
        fetch(`/api/routines/runs?from=${range.from}&to=${range.to}`),
      ]);
      if (rRes.ok) {
        const body = await rRes.json();
        setRoutines(Array.isArray(body.routines) ? body.routines : []);
      }
      if (runRes.ok) {
        const body = await runRes.json();
        setRuns(Array.isArray(body.runs) ? body.runs : []);
      }
    } catch {
      // network hiccup — keep previous data
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to]);

  useEffect(() => {
    void fetchData();
    const t = setInterval(() => void fetchData(), 30_000);
    return () => clearInterval(t);
  }, [fetchData]);

  const byId = useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);
  const entries = useMemo(() => {
    const out: CalendarEntry[] = [];
    for (const run of runs) {
      const routine = byId.get(run.routineId);
      if (routine) out.push({ run, routine });
    }
    return out.sort((a, b) => a.run.at - b.run.at);
  }, [runs, byId]);

  const entriesByDay = useMemo(() => {
    const map = new Map<CalendarDay, CalendarEntry[]>();
    for (const entry of entries) {
      const day = calendarDayOf(new Date(entry.run.at));
      const list = map.get(day);
      if (list) list.push(entry);
      else map.set(day, [entry]);
    }
    return map;
  }, [entries]);

  const upcoming = useMemo(
    () =>
      entries
        .filter((e) => e.run.status === "active" && e.run.at >= Date.now())
        .slice(0, UPCOMING_LIMIT),
    [entries],
  );

  const isEmpty = !loading && routines.length === 0;
  const outsideMonth = (day: CalendarDay) => view === "month" && calendarMonthStart(day) !== calendarMonthStart(anchor);

  const step = (direction: -1 | 1) => {
    setAnchor((a) =>
      view === "month"
        ? addCalendarMonths(a, direction)
        : addCalendarDays(a, direction * (view === "week" ? 7 : 1)),
    );
  };
  const showsToday = useMemo(() => visibleDays.includes(today), [visibleDays, today]);

  const rangeLabel = useMemo(() => {
    const days = visibleDays;
    const first = days[0] ?? anchor;
    const last = days[days.length - 1] ?? anchor;
    if (view === "day") return dayLabel(first, { weekday: "long", month: "long", day: "numeric" });
    if (view === "month") return dayLabel(anchor, { month: "long", year: "numeric" });
    return `${dayLabel(first, { month: "short", day: "numeric" })} – ${dayLabel(last, { month: "short", day: "numeric", year: "numeric" })}`;
  }, [visibleDays, view, anchor]);

  const openCreateAt = (day: CalendarDay, anchorEl: HTMLElement) => {
    const hour = calendarHourOf(Date.now());
    const time = `${String(day === today ? Math.min(23, Math.max(hour + 1, 0)) : 9).padStart(2, "0")}:00`;
    const draft: ScheduleDraft = { ...defaultDraft(), time };
    if (view === "month" || view === "week") {
      draft.kind = "weekly";
      draft.weekday = calendarWeekdayOf(day);
    }
    setCardInitial({ draft: { ...draft, onceDate: day } });
    cardAnchorRef.current = anchorEl;
    setCardAnchor(anchorEl);
    setCardOpen(true);
  };

  const openEdit = (routine: CalendarRoutine, anchorEl: HTMLElement) => {
    setCardInitial({ routine, draft: scheduleToDraft(routine.schedule) });
    cardAnchorRef.current = anchorEl;
    setCardAnchor(anchorEl);
    setCardOpen(true);
  };

  const openCreateCentered = (preset?: { name?: string; time?: string }) => {
    const draft = { ...defaultDraft(), ...(preset?.time ? { time: preset.time } : {}) };
    setCardInitial({ draft });
    cardAnchorRef.current = null;
    setCardAnchor(null);
    setCardOpen(true);
  };

  const [emptyStep, setEmptyStep] = useState(0);
  useEffect(() => {
    if (!isEmpty) return;
    const timer = setInterval(() => setEmptyStep((s) => s + 1), STEP_MS);
    return () => clearInterval(timer);
  }, [isEmpty]);

  const weekdayHeads =
    view === "month" ? (
      <div className="grid grid-cols-7 gap-1" aria-hidden>
        {visibleDays.slice(0, 7).map((day) => (
          <span key={day} className="px-1 text-[10px] font-medium uppercase tracking-wide text-[var(--qube-text-muted)]/70">
            {WEEKDAY_SHORT(day)}
          </span>
        ))}
      </div>
    ) : null;

  const upcomingLabel = (at: number): string => {
    const day = calendarDayOf(new Date(at));
    const time = timeLabel(at);
    if (day === today) return `Today at ${time}`;
    if (day === addCalendarDays(today, 1)) return `Tomorrow at ${time}`;
    return `${dayLabel(day, { weekday: "short", month: "short", day: "numeric" })} at ${time}`;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Toolbar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            onClick={() => step(-1)}
            aria-label={view === "month" ? "Previous month" : view === "week" ? "Previous week" : "Previous day"}
            className="flex size-7 items-center justify-center rounded-lg text-[var(--qube-text-muted)] transition hover:bg-[var(--qube-control-hover)] hover:text-[var(--qube-text)]"
          >
            <ChevronLeftIcon className="size-4" />
          </button>
          <button
            onClick={() => setAnchor(today)}
            disabled={showsToday}
            className="rounded-full border border-[var(--openbot-border)] px-2.5 py-1 text-xs font-medium text-[var(--qube-text)] transition hover:border-[var(--openbot-border-strong)] disabled:opacity-40 disabled:hover:border-[var(--openbot-border)]"
          >
            Today
          </button>
          <button
            onClick={() => step(1)}
            aria-label={view === "month" ? "Next month" : view === "week" ? "Next week" : "Next day"}
            className="flex size-7 items-center justify-center rounded-lg text-[var(--qube-text-muted)] transition hover:bg-[var(--qube-control-hover)] hover:text-[var(--qube-text)]"
          >
            <ChevronRightIcon className="size-4" />
          </button>
          <p className="ml-1.5 text-sm font-semibold text-[var(--qube-text)]" aria-live="polite">
            {rangeLabel}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isEmpty && (
            <>
              <div className="flex items-center rounded-full border border-[var(--openbot-border)] p-0.5">
                {(["day", "week", "month"] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    className="rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition"
                    style={
                      view === v
                        ? { background: "var(--qube-control-active)", color: "var(--qube-text)" }
                        : { color: "var(--qube-text-muted)" }
                    }
                    aria-pressed={view === v}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <button
                onClick={() => openCreateCentered()}
                className="flex items-center gap-1 rounded-full bg-[var(--qube-accent)] px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
              >
                <PlusIcon className="size-3.5" />
                New routine
              </button>
            </>
          )}
        </div>
      </div>

      {/* Body */}
      {isEmpty ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto py-6">
          <EmptyBoard anchorDay={today} step={emptyStep} onSample={(name, time) => openCreateCentered({ time })} />
          <div className="text-center">
            <h3 className="text-lg font-semibold text-[var(--qube-text)]">
              It&apos;s the perfect day to get{" "}
              <span className="relative inline-block font-serif italic" style={{ color: "var(--qube-accent)" }}>
                something done
                <svg
                  aria-hidden
                  viewBox="0 0 100 8"
                  preserveAspectRatio="none"
                  className="absolute -bottom-1 left-0 h-2 w-full"
                >
                  <path
                    d="M2 5 C 22 2, 42 7, 62 4 S 90 3, 98 5"
                    pathLength="1"
                    fill="none"
                    stroke="var(--qube-accent)"
                    strokeWidth="2"
                    strokeLinecap="round"
                    opacity="0.6"
                  />
                </svg>
              </span>
            </h3>
            <p className="mt-1.5 text-sm text-[var(--qube-text-muted)]">
              Schedule work on a repeating cycle or a chosen moment.
              <br />
              Qube runs it in the background and reports back.
            </p>
            <button
              onClick={() => openCreateCentered()}
              className="mt-3 rounded-full bg-[var(--qube-accent)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
            >
              Create routine
            </button>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-3">
          {/* Grid */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {weekdayHeads}
            {view === "day" ? (
              <DayView
                day={anchor}
                entries={entriesByDay.get(anchor) ?? []}
                onOpenRoutine={openEdit}
                onCreate={(el) => openCreateAt(anchor, el)}
              />
            ) : (
              <ol className={`grid min-h-0 flex-1 gap-1 ${view === "month" ? "grid-rows-6" : "grid-rows-1"}`} style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
                {visibleDays.map((day) => {
                  const dayEntries = entriesByDay.get(day) ?? [];
                  const limit = view === "month" ? DAY_CELL_LIMIT.month : DAY_CELL_LIMIT.week;
                  const hidden = Math.max(0, dayEntries.length - limit);
                  const opens = day >= today || (day === today && new Date().getHours() < 23);
                  return (
                    <li
                      key={day}
                      data-day={day}
                      aria-current={day === today ? "date" : undefined}
                      onContextMenu={(e) => {
                        if (!opens) return;
                        e.preventDefault();
                        openCreateAt(day, e.currentTarget);
                      }}
                      onClick={(e) => {
                        if (!opens) return;
                        const target = e.target as HTMLElement;
                        if (target.closest("button")) return;
                        openCreateAt(day, e.currentTarget);
                      }}
                      className="group relative flex min-h-0 flex-col rounded-lg border p-1 transition"
                      style={{
                        borderColor:
                          day === today
                            ? "color-mix(in srgb, var(--qube-accent) 45%, transparent)"
                            : "var(--openbot-border)",
                        background: outsideMonth(day) ? "transparent" : "color-mix(in srgb, var(--openbot-bg-surface) 55%, transparent)",
                        opacity: outsideMonth(day) ? 0.45 : 1,
                        cursor: opens ? "pointer" : "default",
                      }}
                    >
                      <div className="flex items-center justify-between px-0.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setAnchor(day);
                            setView("day");
                          }}
                          aria-label={`Open ${dayLabel(day, { weekday: "long", month: "long", day: "numeric" })}`}
                          className="flex items-baseline gap-1 rounded px-1 py-0.5 text-[10px] text-[var(--qube-text-muted)] transition hover:bg-[var(--qube-control-hover)]"
                        >
                          {view === "week" && <span>{WEEKDAY_SHORT(day)}</span>}
                          <span
                            className="font-semibold"
                            style={day === today ? { color: "var(--qube-accent)" } : { color: "var(--qube-text)" }}
                          >
                            {dayLabel(day, { day: "numeric" })}
                          </span>
                        </button>
                        {opens && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openCreateAt(day, e.currentTarget);
                            }}
                            aria-label={`New routine on ${dayLabel(day, { weekday: "long", month: "long", day: "numeric" })}`}
                            className="flex size-5 items-center justify-center rounded-md text-[var(--qube-text-muted)] opacity-0 transition hover:bg-[var(--qube-control-hover)] hover:text-[var(--qube-text)] group-hover:opacity-100"
                          >
                            <PlusIcon className="size-3" />
                          </button>
                        )}
                      </div>
                      <ul className="mt-0.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden">
                        {dayEntries.slice(0, limit).map((entry) => (
                          <li key={entry.run.id}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                openEdit(entry.routine, e.currentTarget);
                              }}
                              className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition hover:bg-[var(--qube-control-hover)]"
                              style={{ background: `color-mix(in srgb, ${statusColor(entry.run.status)} 10%, transparent)` }}
                              aria-label={`${entry.routine.name} at ${timeLabel(entry.run.at)}`}
                            >
                              <RoutineStatusMark status={entry.run.status} />
                              <span className="shrink-0 text-[10px] font-medium text-[var(--qube-text-muted)]">
                                {timeLabel(entry.run.at)}
                              </span>
                              <span className="truncate text-[11px] font-medium text-[var(--qube-text)]">
                                {entry.routine.name}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      {hidden > 0 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setAnchor(day);
                            setView("day");
                          }}
                          className="mt-0.5 rounded px-1.5 py-0.5 text-left text-[10px] text-[var(--qube-text-muted)] transition hover:text-[var(--qube-text)]"
                        >
                          +{hidden} more
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          {/* Upcoming */}
          <aside className="hidden w-60 shrink-0 flex-col md:flex" aria-labelledby="routine-upcoming-heading">
            <h3 id="routine-upcoming-heading" className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--qube-text-muted)]">
              Upcoming
            </h3>
            {upcoming.length === 0 ? (
              <p className="text-xs text-[var(--qube-text-muted)]">Nothing scheduled yet.</p>
            ) : (
              <ul className="flex flex-col gap-1.5 overflow-y-auto">
                {upcoming.map((entry) => (
                  <li key={entry.run.id}>
                    <button
                      onClick={(e) => openEdit(entry.routine, e.currentTarget)}
                      className="flex w-full flex-col gap-0.5 rounded-lg border border-[var(--openbot-border)] bg-[var(--openbot-bg-surface)] p-2 text-left transition hover:border-[var(--openbot-border-strong)]"
                    >
                      <span className="flex items-center gap-1.5">
                        <RoutineStatusMark status={entry.run.status} />
                        <span className="truncate text-xs font-semibold text-[var(--qube-text)]">
                          {entry.routine.name}
                        </span>
                      </span>
                      <span className="text-[10px] text-[var(--qube-text-muted)]">
                        {upcomingLabel(entry.run.at)} · {routineScheduleSummary(entry.routine.schedule)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}

      {/* Create / edit popover */}
      <RoutineCard
        open={cardOpen}
        onOpenChange={(v) => {
          setCardOpen(v);
          if (!v) setCardAnchor(null);
        }}
        anchor={cardAnchor}
        initialName={cardInitial.routine?.name ?? ""}
        initialInstruction={cardInitial.routine?.instruction ?? ""}
        initialDraft={cardInitial.draft}
        initialStatus={cardInitial.routine?.status ?? "active"}
        routineId={cardInitial.routine?.id}
        onSaved={() => void fetchData()}
      />

      {loading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-busy="true">
          <span className="sr-only">Loading routines…</span>
        </div>
      )}
      <span className="sr-only">Time zone: {localTimeZone()}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Day view                                                            */
/* ------------------------------------------------------------------ */

const DayView: FC<{
  day: CalendarDay;
  entries: CalendarEntry[];
  onOpenRoutine: (routine: CalendarRoutine, el: HTMLElement) => void;
  onCreate: (el: HTMLElement) => void;
}> = ({ day, entries, onOpenRoutine, onCreate }) => {
  const byHour = useMemo(() => {
    const map = new Map<number, CalendarEntry[]>();
    for (const entry of entries) {
      const hour = calendarHourOf(entry.run.at);
      const list = map.get(hour);
      if (list) list.push(entry);
      else map.set(hour, [entry]);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [entries]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto rounded-lg border border-[var(--openbot-border)] bg-[color-mix(in_srgb,var(--openbot-bg-surface)_55%,transparent)] p-3">
      {byHour.length === 0 ? (
        <p className="py-6 text-center text-xs text-[var(--qube-text-muted)]">Nothing scheduled on this day.</p>
      ) : (
        byHour.map(([hour, group]) => (
          <section key={hour} data-hour={hour} className="mb-3">
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--qube-text-muted)]">
              {new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: "numeric" })}
            </h3>
            <ul className="flex flex-col gap-1">
              {group.map((entry) => (
                <li key={entry.run.id}>
                  <button
                    onClick={(e) => onOpenRoutine(entry.routine, e.currentTarget)}
                    className="flex w-full items-center gap-2 rounded-lg border border-[var(--openbot-border)] bg-[var(--openbot-bg-surface)] px-2.5 py-2 text-left transition hover:border-[var(--openbot-border-strong)]"
                  >
                    <RoutineStatusMark status={entry.run.status} />
                    <span className="text-xs font-medium text-[var(--qube-text-muted)]">{timeLabel(entry.run.at)}</span>
                    <span className="text-xs font-semibold text-[var(--qube-text)]">{entry.routine.name}</span>
                    <span className="ml-auto truncate text-[10px] text-[var(--qube-text-muted)]">
                      {routineScheduleSummary(entry.routine.schedule)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <button
        onClick={(e) => onCreate(e.currentTarget)}
        className="mt-auto flex items-center gap-1.5 self-start rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--qube-text-muted)] transition hover:bg-[var(--qube-control-hover)] hover:text-[var(--qube-text)]"
      >
        <PlusIcon className="size-3.5" />
        New routine
      </button>
    </div>
  );
};
