/**
 * Routines — server-side store and executor for the Scheduling page.
 *
 * A routine is a named instruction on a recurring (or one-shot) schedule.
 * When a routine is due the scheduler dispatches it as a headless secondary
 * session (same path as scheduled tasks) and records the run; the user only
 * ever sees the result in the calendar/event feed, never the session itself.
 */

import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getDataDir } from "@/lib/data-dir";
import {
  isRoutineSchedule,
  materializeOccurrences,
  routineNextRunAt,
  type RoutineRunStatus,
  type RoutineSchedule,
  type RoutineStatus,
} from "@/lib/scheduling/routine-schedule";

export interface QubeRoutine {
  id: string;
  name: string;
  instruction: string;
  schedule: RoutineSchedule;
  status: RoutineStatus;
  createdAt: number;
  updatedAt: number;
  lastRunAt: number | null;
  nextRunAt: number | null;
}

export interface QubeRoutineRun {
  id: string;
  routineId: string;
  /** Epoch ms of the scheduled occurrence. */
  at: number;
  status: RoutineRunStatus;
  note?: string;
  duration?: number;
}

const ROUTINES_FILE = () => join(getDataDir(), ".memory", "routines.json");
const RUNS_FILE = () => join(getDataDir(), ".memory", "routine-runs.json");
const MAX_RUNS = 1000;

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function ensureDir() {
  const dir = join(getDataDir(), ".memory");
  if (!existsSync(dir)) await mkdir(dir, { recursive: true });
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    if (!existsSync(file)) return fallback;
    return JSON.parse(await readFile(file, "utf-8")) as T;
  } catch (e) {
    console.error("[routines] failed to read", file, e);
    return fallback;
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await ensureDir();
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2), "utf-8");
  await rename(tmp, file);
}

export async function listRoutines(): Promise<QubeRoutine[]> {
  const data = await readJson<{ routines?: QubeRoutine[] }>(ROUTINES_FILE(), { routines: [] });
  const routines = (Array.isArray(data.routines) ? data.routines : []).filter(
    (r) => r && typeof r.id === "string" && isRoutineSchedule(r.schedule),
  );
  return routines;
}

async function saveRoutines(routines: QubeRoutine[]): Promise<void> {
  await writeJson(ROUTINES_FILE(), { version: 1, routines });
}

export async function listRuns(): Promise<QubeRoutineRun[]> {
  const data = await readJson<{ runs?: QubeRoutineRun[] }>(RUNS_FILE(), { runs: [] });
  return Array.isArray(data.runs) ? data.runs : [];
}

export async function recordRun(run: QubeRoutineRun): Promise<void> {
  const runs = await listRuns();
  runs.push(run);
  runs.sort((a, b) => a.at - b.at);
  // Keep the recent history bounded.
  const trimmed = runs.slice(-MAX_RUNS);
  await writeJson(RUNS_FILE(), { version: 1, runs: trimmed });
}

export async function updateRunStatus(runId: string, status: RoutineRunStatus, note?: string): Promise<void> {
  const runs = await listRuns();
  const run = runs.find((r) => r.id === runId);
  if (!run) return;
  run.status = status;
  if (note !== undefined) run.note = note.slice(0, 400);
  await writeJson(RUNS_FILE(), { version: 1, runs });
}

function recalcNextRun(routine: QubeRoutine): void {
  if (routine.status !== "active") {
    routine.nextRunAt = null;
    return;
  }
  const after = Math.max(routine.lastRunAt ?? 0, Date.now());
  routine.nextRunAt = routineNextRunAt(routine.schedule, after);
}

export function validateRoutineInput(input: {
  name?: unknown;
  instruction?: unknown;
  schedule?: unknown;
}): { name: string; instruction: string; schedule: RoutineSchedule } | null {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const instruction = typeof input.instruction === "string" ? input.instruction.trim() : "";
  if (!name || name.length > 120 || !instruction || instruction.length > 4000) return null;
  if (!isRoutineSchedule(input.schedule)) return null;
  return { name, instruction, schedule: input.schedule };
}

export async function createRoutine(fields: {
  name: string;
  instruction: string;
  schedule: RoutineSchedule;
}): Promise<QubeRoutine> {
  const now = Date.now();
  const routine: QubeRoutine = {
    id: newId("routine"),
    name: fields.name,
    instruction: fields.instruction,
    schedule: fields.schedule,
    status: "active",
    createdAt: now,
    updatedAt: now,
    lastRunAt: null,
    nextRunAt: null,
  };
  recalcNextRun(routine);
  const routines = await listRoutines();
  routines.push(routine);
  await saveRoutines(routines);
  ensureRoutinesScheduled();
  return routine;
}

export async function updateRoutine(
  id: string,
  patch: {
    name?: string;
    instruction?: string;
    schedule?: RoutineSchedule;
    status?: RoutineStatus;
  },
): Promise<QubeRoutine | null> {
  const routines = await listRoutines();
  const routine = routines.find((r) => r.id === id);
  if (!routine) return null;
  if (typeof patch.name === "string" && patch.name.trim()) routine.name = patch.name.trim();
  if (typeof patch.instruction === "string" && patch.instruction.trim())
    routine.instruction = patch.instruction.trim();
  if (patch.schedule && isRoutineSchedule(patch.schedule)) {
    routine.schedule = patch.schedule;
    routine.lastRunAt = null;
  }
  if (patch.status === "active" || patch.status === "paused") routine.status = patch.status;
  routine.updatedAt = Date.now();
  recalcNextRun(routine);
  await saveRoutines(routines);
  ensureRoutinesScheduled();
  return routine;
}

export async function deleteRoutine(id: string): Promise<boolean> {
  const routines = await listRoutines();
  const next = routines.filter((r) => r.id !== id);
  if (next.length === routines.length) return false;
  await saveRoutines(next);
  return true;
}

/**
 * Runs recorded for [fromMs, toMs] PLUS materialized future occurrences so
 * the calendar always shows what is coming even before it executes. Past
 * occurrences appear only when a real run was recorded.
 */
export async function runsInRange(fromMs: number, toMs: number): Promise<QubeRoutineRun[]> {
  const [routines, recorded] = await Promise.all([listRoutines(), listRuns()]);
  const byId = new Map(routines.map((r) => [r.id, r]));
  const out: QubeRoutineRun[] = recorded.filter(
    (run) => run.at >= fromMs && run.at <= toMs && byId.has(run.routineId),
  );
  const recordedKeys = new Set(out.map((run) => `${run.routineId}@${run.at}`));
  const now = Date.now();
  for (const routine of routines) {
    if (routine.status !== "active") continue;
    const occurrences = materializeSafe(routine, Math.max(fromMs, now), toMs);
    for (const at of occurrences) {
      if (recordedKeys.has(`${routine.id}@${at}`)) continue;
      out.push({ id: `virtual_${routine.id}_${at}`, routineId: routine.id, at, status: "active" });
    }
  }
  out.sort((a, b) => a.at - b.at);
  return out.slice(0, 600);
}

function materializeSafe(routine: QubeRoutine, fromMs: number, toMs: number): number[] {
  try {
    return materializeOccurrences(routine.schedule, fromMs, toMs);
  } catch {
    return [];
  }
}

/** Public so the scheduler tick can run due routines without cycles. */
export async function runDueRoutines(): Promise<void> {
  const routines = await listRoutines();
  const now = Date.now();
  const due = routines.filter((r) => r.status === "active" && r.nextRunAt != null && r.nextRunAt <= now);
  if (due.length === 0) return;

  let dirty = false;
  for (const routine of due) {
    const scheduledAt = routine.nextRunAt ?? now;
    routine.lastRunAt = scheduledAt;
    recalcNextRun(routine);
    dirty = true;

    const runId = newId("run");
    void recordRun({ id: runId, routineId: routine.id, at: scheduledAt, status: "active" });

    // Dispatch as a headless secondary session — never blocks the scheduler,
    // never talks to the user. The result lands in the run history and,
    // for completions/failures, in the session event feed.
    void (async () => {
      try {
        const { executePiTask } = await import("@/lib/pi/task-runner");
        const { DEFAULT_TASK_PERMISSIONS } = await import("@/lib/scheduler/types");
        const synthetic = {
          id: `routine_${routine.id}_${scheduledAt}`,
          type: "scheduled" as const,
          name: routine.name,
          instructions: routine.instruction,
          schedule: { kind: "none" as const },
          enabled: true,
          permissions: { ...DEFAULT_TASK_PERMISSIONS, runCommands: true, webAccess: true },
          createdAt: routine.createdAt,
          updatedAt: routine.updatedAt,
          lastRunAt: null,
          nextRunAt: null,
        };
        const result = await executePiTask(synthetic);
        await updateRunStatus(runId, result.status === "success" ? "completed" : "failed", result.output?.slice(0, 400));
        const { appendEvent } = await import("@/lib/agent/session-events");
        await appendEvent({
          kind: result.status === "success" ? "routine_completed" : "routine_failed",
          title: result.status === "success" ? `Routine completed: ${routine.name}` : `Routine failed: ${routine.name}`,
          detail: result.output?.slice(0, 200) || undefined,
          sessionId: runId,
        });
      } catch (error) {
        await updateRunStatus(runId, "failed", String(error).slice(0, 400));
      }
    })();
  }
  if (dirty) await saveRoutines(routines);
}

let scheduled = false;

/** Kick a background check soon after any routine mutation. */
export function ensureRoutinesScheduled(): void {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    void runDueRoutines().catch(() => {});
  }, 250);
}
