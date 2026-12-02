"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckIcon, ChevronRightIcon, Loader2Icon, PlusIcon } from "lucide-react";

import { QubeMascot } from "@/components/mascot/qube-mascot";
import { cn } from "@/lib/utils";
import { PageFrame } from "./page-frame";

type GoalStatus = "open" | "in_progress" | "done" | "dropped";

interface GoalTask {
  id: string;
  title: string;
  status: GoalStatus;
  source: string;
}

interface Goal {
  id: string;
  topic: string;
  doneCriteria?: string;
  status: GoalStatus;
  createdAt: number;
  updatedAt: number;
  tasks: GoalTask[];
}

/** A goal is finished by tapping the tick; the row leaves the list. */
async function setGoalStatus(id: string, status: GoalStatus): Promise<void> {
  const res = await fetch(`/api/goals/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "set_status", status }),
  });
  if (!res.ok) throw new Error("Could not update the goal.");
}

async function setTaskStatus(goalId: string, taskId: string, status: GoalStatus): Promise<void> {
  const res = await fetch(`/api/goals/${encodeURIComponent(goalId)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "set_task_status", taskId, status }),
  });
  if (!res.ok) throw new Error("Could not update the step.");
}

async function addGoal(title: string, doneCriteria?: string): Promise<{ goal: Goal; created: boolean }> {
  const res = await fetch("/api/goals", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title, doneCriteria }),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.goal) throw new Error(payload?.error || "Could not add the goal.");
  return { goal: payload.goal as Goal, created: payload.created === true };
}

export function GoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [merged, setMerged] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/goals", { cache: "no-store" });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.ok) throw new Error(payload?.error || "Could not load goals.");
      setGoals(payload.goals as Goal[]);
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Could not load goals.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCount = useMemo(() => goals.filter((g) => g.status !== "done").length, [goals]);

  const submit = useCallback(async () => {
    const title = draft.trim();
    if (!title || saving) return;
    setSaving(true);
    setAddError(null);
    try {
      const { goal, created } = await addGoal(title);
      setDraft("");
      setAdding(false);
      setMerged(created ? null : goal.id);
      if (!created) setExpanded((current) => ({ ...current, [goal.id]: true }));
      await load();
    } catch (e: any) {
      setAddError(e?.message || "Could not add the goal.");
    } finally {
      setSaving(false);
    }
  }, [draft, load, saving]);

  const complete = useCallback(
    async (goal: Goal) => {
      setBusy((current) => ({ ...current, [goal.id]: true }));
      // Optimistic: the row is leaving either way, and a failure reloads.
      setGoals((current) => current.filter((g) => g.id !== goal.id));
      try {
        await setGoalStatus(goal.id, "done");
      } catch (e: any) {
        setError(e?.message || "Could not update the goal.");
        await load();
      } finally {
        setBusy((current) => {
          const next = { ...current };
          delete next[goal.id];
          return next;
        });
      }
    },
    [load],
  );

  const toggleTask = useCallback(
    async (goal: Goal, task: GoalTask) => {
      const status: GoalStatus = task.status === "done" ? "open" : "done";
      setBusy((current) => ({ ...current, [task.id]: true }));
      setGoals((current) =>
        current.map((g) =>
          g.id === goal.id
            ? { ...g, tasks: g.tasks.map((t) => (t.id === task.id ? { ...t, status } : t)) }
            : g,
        ),
      );
      try {
        await setTaskStatus(goal.id, task.id, status);
      } catch (e: any) {
        setError(e?.message || "Could not update the step.");
        await load();
      } finally {
        setBusy((current) => {
          const next = { ...current };
          delete next[task.id];
          return next;
        });
      }
    },
    [load],
  );

  return (
    <PageFrame
      title="Goals"
      description={
        openCount > 0
          ? "What you want done. Each goal holds the steps Qube is taking toward it."
          : "What you want done. Qube breaks each goal into steps as it works."
      }
      actions={
        <button
          type="button"
          onClick={() => {
            setAdding(true);
            setMerged(null);
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[13px] font-medium text-background transition-opacity hover:opacity-90"
        >
          <PlusIcon className="size-3.5" />
          Add goal
        </button>
      }
    >
      {adding ? (
        <form
          className="mb-4 rounded-xl border border-border bg-muted/40 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <textarea
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setAdding(false);
                setDraft("");
                setAddError(null);
              }
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void submit();
              }
            }}
            rows={2}
            maxLength={200}
            placeholder="Describe the goal — “plan the Lisbon trip”, “get the tile quote approved”"
            className="w-full resize-none bg-transparent text-[14px] leading-relaxed outline-none placeholder:text-muted-foreground/70"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-[12px] text-muted-foreground">
              {addError ? <span className="text-destructive">{addError}</span> : "Enter adds it · Esc cancels"}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setAdding(false);
                  setDraft("");
                  setAddError(null);
                }}
                className="h-8 rounded-lg px-3 text-[13px] text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!draft.trim() || saving}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[13px] font-medium text-background transition-opacity disabled:opacity-40"
              >
                {saving ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
                Add
              </button>
            </div>
          </div>
        </form>
      ) : null}

      {error ? (
        <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 py-10 text-[13px] text-muted-foreground">
          <Loader2Icon className="size-4 animate-spin" /> Loading your goals…
        </div>
      ) : goals.length === 0 ? (
        <EmptyGoals onAdd={() => setAdding(true)} />
      ) : (
        <ul className="flex flex-col gap-1.5" aria-label="Goals">
          {goals.map((goal) => {
            const open = expanded[goal.id] === true;
            const done = goal.tasks.filter((t) => t.status === "done").length;
            const total = goal.tasks.length;
            return (
              <li
                key={goal.id}
                className={cn(
                  "rounded-xl border border-border/70 bg-background transition-colors",
                  merged === goal.id && "border-foreground/25 ring-1 ring-foreground/10",
                )}
              >
                <div className="flex items-center gap-2 px-2.5 py-2">
                  <button
                    type="button"
                    onClick={() => setExpanded((current) => ({ ...current, [goal.id]: !open }))}
                    aria-expanded={open}
                    aria-label={open ? "Hide the steps" : "Show the steps"}
                    className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
                  >
                    <ChevronRightIcon className={cn("size-4 transition-transform", open && "rotate-90")} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setExpanded((current) => ({ ...current, [goal.id]: !open }))}
                    className="min-w-0 flex-1 py-0.5 text-left"
                  >
                    <span className="block truncate text-[14px] leading-snug">{goal.topic}</span>
                    <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">
                      {goal.doneCriteria
                        ? goal.doneCriteria
                        : total > 0
                          ? `${done}/${total} steps done`
                          : "No steps yet — Qube adds them as it works"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void complete(goal)}
                    disabled={busy[goal.id] === true}
                    aria-label={`Mark “${goal.topic}” done`}
                    title="Mark done"
                    className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground disabled:opacity-40"
                  >
                    {busy[goal.id] ? <Loader2Icon className="size-3.5 animate-spin" /> : <CheckIcon className="size-3.5" />}
                  </button>
                </div>

                {open ? (
                  <div className="border-t border-border/60 px-2.5 py-2 pl-[38px]">
                    {total === 0 ? (
                      <p className="py-1 text-[12px] text-muted-foreground">
                        Qube will add the steps here the next time it works on this goal.
                      </p>
                    ) : (
                      <ul className="flex flex-col gap-0.5">
                        {goal.tasks.map((task) => {
                          const taskDone = task.status === "done" || task.status === "dropped";
                          return (
                            <li key={task.id} className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void toggleTask(goal, task)}
                                disabled={busy[task.id] === true}
                                aria-pressed={task.status === "done"}
                                aria-label={`${taskDone ? "Reopen" : "Complete"} “${task.title}”`}
                                className={cn(
                                  "flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors",
                                  taskDone
                                    ? "border-foreground/30 bg-foreground text-background"
                                    : "border-border hover:border-foreground/40",
                                )}
                              >
                                {taskDone ? <CheckIcon className="size-2.5" strokeWidth={3} /> : null}
                              </button>
                              <span
                                className={cn(
                                  "min-w-0 flex-1 truncate py-0.5 text-[13px] leading-snug",
                                  taskDone && "text-muted-foreground line-through",
                                  task.status === "in_progress" && !taskDone && "font-medium",
                                )}
                              >
                                {task.title}
                              </span>
                              {task.status === "in_progress" ? (
                                <span className="shrink-0 text-[11px] text-muted-foreground">working</span>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </PageFrame>
  );
}

function EmptyGoals({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border/70 px-6 py-16 text-center">
      <div className="motion-safe:animate-[goals-bob_3.4s_ease-in-out_infinite]">
        <QubeMascot size={64} mood="attentive" />
      </div>
      <h2 className="text-[15px] font-medium">Nothing on your list yet</h2>
      <p className="max-w-[340px] text-[13px] leading-relaxed text-muted-foreground">
        Tell Qube what you want done in the conversation, or add a goal here. It breaks each one into steps and keeps
        working on it in the background.
      </p>
      <button
        type="button"
        onClick={onAdd}
        className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] transition-colors hover:bg-foreground/6"
      >
        <PlusIcon className="size-3.5" />
        Add your first goal
      </button>
      <style>{`@keyframes goals-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-6px) } }`}</style>
    </div>
  );
}
