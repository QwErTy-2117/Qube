"use client";

/**
 * Goals page — the only user-facing goal/task surface (replaces Tasks).
 *
 * Renders like a to-do list: each goal is a row with its checkbox on the
 * right, expandable to reveal the tasks Qube's secondary sessions created
 * and are executing. Creating a goal = describing the outcome (top-right
 * button) — the agent plans tasks automatically in the background. Progress
 * updates live as secondary sessions complete their tasks.
 *
 * Tasks are internal work items: they exist ONLY inside their goal here —
 * there is no separate Tasks page or navigation.
 */

import { useCallback, useEffect, useMemo, useState, type FC } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckIcon,
  ChevronDownIcon,
  CircleDashedIcon,
  Loader2Icon,
  PlusIcon,
  AlertCircleIcon,
  CircleCheckIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/shell/page-header";
import { Mascot2D } from "@/components/chat/mascot/Mascot2D";
import { emitMascot } from "@/components/chat/mascot/mascot-bus";

type GoalTask = {
  id: string;
  title: string;
  status: "pending" | "in_progress" | "completed" | "failed";
  note?: string;
};

type Goal = {
  id: string;
  title: string;
  doneCriteria?: string;
  status: "active" | "awaiting_input" | "completed" | "dropped";
  tasks: GoalTask[];
  createdAt: number;
  updatedAt: number;
  progress: { total: number; completed: number; failed: number; fraction: number };
  executing?: boolean;
};

async function fetchGoals(): Promise<Goal[]> {
  try {
    const res = await fetch("/api/goals", { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.goals) ? data.goals : [];
  } catch {
    return [];
  }
}

const STATUS_META: Record<Goal["status"], { label: string; tint: string }> = {
  active: { label: "Active", tint: "var(--qube-accent)" },
  awaiting_input: { label: "Needs input", tint: "var(--openbot-warning)" },
  completed: { label: "Completed", tint: "var(--qube-success)" },
  dropped: { label: "Dropped", tint: "var(--qube-text-dim)" },
};

const TaskRow: FC<{ task: GoalTask }> = ({ task }) => {
  const done = task.status === "completed";
  const failed = task.status === "failed";
  const running = task.status === "in_progress";
  return (
    <div className="flex items-start gap-2.5 rounded-[var(--openbot-radius-md)] px-2 py-1.5 transition-colors hover:bg-[var(--qube-control-hover)]/60">
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
        {running ? (
          <Loader2Icon className="size-3.5 animate-spin text-muted-foreground" />
        ) : done ? (
          <CircleCheckIcon className="size-4 text-[var(--qube-success)]" />
        ) : failed ? (
          <AlertCircleIcon className="size-4 text-[var(--qube-danger)]" />
        ) : (
          <CircleDashedIcon className="size-3.5 text-muted-foreground/70" />
        )}
      </span>
      <span className={cn("min-w-0 flex-1 text-[13px] leading-snug", done ? "text-muted-foreground line-through" : "text-foreground")}>
        {task.title}
        {task.note ? <span className="block truncate text-xs text-muted-foreground">{task.note}</span> : null}
      </span>
    </div>
  );
};

const GoalRow: FC<{
  goal: Goal;
  expanded: boolean;
  onToggleExpand: () => void;
  onComplete: (goal: Goal) => void;
}> = ({ goal, expanded, onToggleExpand, onComplete }) => {
  const meta = STATUS_META[goal.status];
  const checked = goal.status === "completed";
  const p = goal.progress;
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)] transition-colors hover:border-[var(--qube-border-strong)]",
        expanded && "border-[var(--qube-border-strong)]",
      )}
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <button
          onClick={onToggleExpand}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-expanded={expanded}
        >
          <ChevronDownIcon
            className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", expanded && "rotate-180")}
          />
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-sm font-medium text-foreground", checked && "text-muted-foreground line-through")}>
              {goal.title}
            </span>
            <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1" style={{ color: meta.tint }}>
                <span className="size-1.5 rounded-full" style={{ backgroundColor: meta.tint }} />
                {meta.label}
              </span>
              {p.total > 0 ? <span>· {p.completed}/{p.total} tasks</span> : goal.executing ? <span>· planning…</span> : null}
            </span>
          </span>
        </button>
        {/* Progress bar */}
        {p.total > 0 && (
          <span className="hidden w-24 shrink-0 sm:block" aria-hidden>
            <span className="block h-1 w-full overflow-hidden rounded-full bg-[var(--qube-control-active)]">
              <span
                className="block h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.round(p.fraction * 100)}%`, backgroundColor: checked ? "var(--qube-success)" : "var(--qube-accent)" }}
              />
            </span>
          </span>
        )}
        {/* Checkbox on the right — marks the goal completed */}
        <button
          onClick={() => onComplete(goal)}
          aria-label={checked ? "Mark goal as not done" : "Mark goal as completed"}
          title={checked ? "Mark as not done" : "Mark as completed"}
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-full border transition-all duration-150",
            checked
              ? "border-[var(--qube-success)] bg-[var(--qube-success)] text-white"
              : "border-[var(--qube-border-strong)] text-transparent hover:border-[var(--qube-accent)] hover:text-[var(--qube-accent)]",
          )}
        >
          <CheckIcon className="size-3" strokeWidth={3} />
        </button>
      </div>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <div className="border-t border-[var(--qube-border)] px-3 py-2">
              {goal.tasks.length === 0 ? (
                <p className="flex items-center gap-2 px-2 py-1.5 text-xs text-muted-foreground">
                  {goal.executing || goal.status === "active" ? (
                    <>
                      <Loader2Icon className="size-3.5 animate-spin" />
                      Qube is planning tasks for this goal…
                    </>
                  ) : (
                    "No tasks yet."
                  )}
                </p>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {goal.tasks.map((t) => (
                    <TaskRow key={t.id} task={t} />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const GoalsPage: FC = () => {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    const list = await fetchGoals();
    setGoals(list);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const create = useCallback(async () => {
    const clean = title.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    try {
      await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: clean }),
      });
      setTitle("");
      setCreating(false);
      emitMascot("jump");
      await load();
    } finally {
      setSubmitting(false);
    }
  }, [title, submitting, load]);

  const complete = useCallback(
    async (goal: Goal) => {
      const next = goal.status === "completed" ? "active" : "completed";
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? { ...g, status: next as Goal["status"] } : g)));
      try {
        await fetch(`/api/goals/${goal.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: next }),
        });
      } catch {}
      void load();
    },
    [load],
  );

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const active = useMemo(() => goals.filter((g) => g.status === "active" || g.status === "awaiting_input"), [goals]);
  const finished = useMemo(() => goals.filter((g) => g.status === "completed"), [goals]);

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col overflow-hidden">
      <PageHeader
        title="Goals"
        subtitle="What Qube is achieving for you — tasks are planned and run automatically"
        backHref="/"
        actions={
          <Button
            onClick={() => setCreating((v) => !v)}
            className="h-8 gap-1.5 rounded-full bg-[var(--qube-accent)] px-4 text-sm font-medium text-white hover:bg-[var(--qube-accent-hover)]"
          >
            <PlusIcon className="size-4" />
            New goal
          </Button>
        }
      />

      <AnimatePresence initial={false}>
        {creating && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="px-5"
          >
            <div className="flex items-center gap-2 rounded-[var(--openbot-radius-card)] border border-[var(--qube-border-strong)] bg-[var(--qube-surface)] p-2">
              <Input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void create();
                  if (e.key === "Escape") setCreating(false);
                }}
                placeholder="Describe what you want achieved — Qube breaks it down and works on it in the background"
                className="min-w-0 flex-1 border-0 bg-transparent text-sm shadow-none focus-visible:ring-0"
              />
              <Button onClick={() => void create()} disabled={!title.trim() || submitting} className="h-8 rounded-full bg-[var(--qube-accent)] px-4 text-sm text-white hover:bg-[var(--qube-accent-hover)]">
                {submitting ? <Loader2Icon className="size-4 animate-spin" /> : "Add goal"}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-3">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" />
            Loading goals…
          </div>
        ) : goals.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 pt-16 text-center">
            <Mascot2D size={72} mood="idle" onClick={() => emitMascot("giggle")} />
            <p className="text-sm font-medium text-foreground">No goals yet</p>
            <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
              Describe an outcome — a trip, a project, anything you want done — and Qube will plan the tasks and work towards it in the background.
            </p>
            <Button
              onClick={() => setCreating(true)}
              className="mt-1 h-8 rounded-full bg-[var(--qube-accent)] px-4 text-sm text-white hover:bg-[var(--qube-accent-hover)]"
            >
              <PlusIcon className="size-4" />
              Create your first goal
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-2">
              {active.map((g) => (
                <GoalRow key={g.id} goal={g} expanded={expanded.has(g.id)} onToggleExpand={() => toggleExpand(g.id)} onComplete={complete} />
              ))}
            </section>
            {finished.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Completed</h2>
                {finished.map((g) => (
                  <GoalRow key={g.id} goal={g} expanded={expanded.has(g.id)} onToggleExpand={() => toggleExpand(g.id)} onComplete={complete} />
                ))}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
