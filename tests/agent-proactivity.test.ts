/**
 * Agent-vs-chatbot audit regression tests (fixes #1-#9).
 *
 * Covers the new behavior without any model call:
 * - one-shot vs recurring schedule gate (fix #1)
 * - verified announcement delivery (fix #6)
 * - heartbeat dedup + no-loss requeue (fix #4/#6)
 * - durable goals shared chat <-> background (fix #5)
 * - heartbeat engine decision (fix #4)
 * - discovery sweep worthiness (fix #9)
 * - background prompt lanes + headless plan (fix #2/#3)
 *
 * Run: npx tsx --test tests/agent-proactivity.test.ts (or `npm test`)
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.QUBE_DATA_DIR = process.env.QUBE_DATA_DIR || mkdtempSync(join(tmpdir(), "qube-agent-pro-test-"));

import { hasSchedulingCue } from "@/lib/pi/agent-tools";
import {
  announcementMentionedInReply,
  markAnnouncementsDeliveredIfMentioned,
  recordAnnouncement,
  getPendingAnnouncements,
  markAnnouncementsDelivered,
} from "@/lib/scheduler/announcements";

const uid = () => `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

describe("schedule gate: one-shot reads run inline, recurring cues schedule (fix #1)", () => {
  it("rejects immediate price checks with no recurring cue", () => {
    assert.equal(hasSchedulingCue("Price check — check the price of headphones X right now"), false);
    assert.equal(hasSchedulingCue("What does the M4 MacBook cost?"), false);
  });

  it("accepts explicit recurring / monitor cues", () => {
    assert.equal(hasSchedulingCue("Tell me when the price drops below €800"), true);
    assert.equal(hasSchedulingCue("Keep an eye on GPU prices"), true);
    assert.equal(hasSchedulingCue("Every Friday send me the changelog"), true);
    assert.equal(hasSchedulingCue("Remind me tomorrow to call Ana"), true);
    assert.equal(hasSchedulingCue("Daily AI News Report with sources"), true);
  });
});

describe("verified announcement delivery (fix #6)", () => {
  it("generic greetings do not count as mentions", () => {
    const a = { taskName: "Daily AI News Report", excerpt: "New open-weights model released with benchmarks" };
    assert.equal(announcementMentionedInReply(a, "Hi! How can I help you today?"), false);
    assert.equal(announcementMentionedInReply(a, "hi"), false);
  });

  it("task-name or excerpt mentions count", () => {
    const a = { taskName: "Daily AI News Report", excerpt: "New open-weights model released with benchmarks" };
    assert.equal(announcementMentionedInReply(a, "Your Daily AI News Report is ready — top story inside."), true);
    assert.equal(announcementMentionedInReply(a, "Quick note: new open-weights model released with benchmarks today."), true);
  });

  it("only mentioned announcements are marked delivered", async () => {
    const t1 = `t-verify-a-${uid()}`;
    const t2 = `t-verify-b-${uid()}`;
    const r1 = await recordAnnouncement({ taskId: t1, taskName: "Morning Digest Alpha", output: "Alpha report body with enough length to be meaningful here." });
    const r2 = await recordAnnouncement({ taskId: t2, taskName: "Evening Digest Beta", output: "Beta report body with enough length to be meaningful here." });
    assert.ok(r1 && r2);
    const marked = await markAnnouncementsDeliveredIfMentioned(
      [r1!, r2!],
      "Here is your Morning Digest Alpha with today's headlines.",
    );
    assert.deepEqual(marked, [r1!.id]);
    const pending = await getPendingAnnouncements(50);
    assert.ok(!pending.some((a) => a.id === r1!.id), "mentioned announcement delivered");
    assert.ok(pending.some((a) => a.id === r2!.id), "unmentioned announcement stays pending");
    await markAnnouncementsDelivered([r2!.id]);
  });
});

describe("heartbeat dedup + no-loss requeue (fix #4/#6)", () => {
  it("duplicate notes are rejected, fileRefs are stored", async () => {
    const hb = await import("@/lib/scheduler/heartbeat-state");
    const note = `hb-dupe-${uid()} — 3 Gmail threads about Saturday + draft reply`;
    const first = await hb.addPendingAction(note, undefined, ["documents/party-plan.md"]);
    assert.equal(first.added, true);
    const second = await hb.addPendingAction(note);
    assert.equal(second.duplicate, true);
    const state = await hb.loadHeartbeatState();
    const stored = state.pendingActions.find((a) => a.description === note);
    assert.ok(stored, "note persisted");
    assert.deepEqual(stored!.fileRefs, ["documents/party-plan.md"]);
  });

  it("consumed dues are re-queued after a quiet tick instead of lost", async () => {
    const hb = await import("@/lib/scheduler/heartbeat-state");
    const note = `hb-requeue-${uid()} — pending paper to compile`;
    await hb.addPendingAction(note);
    const due = await hb.consumeDueActions();
    assert.ok(due.some((d) => d.description === note), "due consumed");
    const afterConsume = await hb.loadHeartbeatState();
    assert.ok(!afterConsume.pendingActions.some((a) => a.description === note), "removed on consume");
    await hb.requeueDueActions(due.filter((d) => d.description === note));
    const afterRequeue = await hb.loadHeartbeatState();
    assert.ok(afterRequeue.pendingActions.some((a) => a.description === note), "restored by requeue");
  });
});

describe("durable goals and their tasks (goal -> task model)", () => {
  it("merges a repeated goal, attaches a chat plan as tasks, and closes cleanly", async () => {
    const goals = await import("@/lib/goals/store");
    const topic = `goal-topic-${uid()}`;
    const thread = `thread_${uid()}`;
    const g1 = await goals.upsertGoal({ topic, lane: "prep", source: "test", threadId: thread, fileRefs: ["documents/paper.pdf"] });
    const g2 = await goals.upsertGoal({ topic: `  ${topic.toUpperCase()}  `, lane: "prep", source: "test" });
    assert.equal(g1.id, g2.id, "same topic (any case/space) merges into one goal");
    assert.equal(g2.created, false, "the merge is reported, not a new goal");

    const item = `chat-plan-item-${uid()}`;
    const tasks = await goals.mirrorChatPlan(thread, [
      { content: item, status: "in_progress", activeForm: "Working" },
    ]);
    assert.equal(tasks.length, 1, "the chat plan became a task");
    const stored = await goals.getGoal(g1.id);
    assert.equal(stored?.tasks.length, 1);
    assert.equal(stored?.tasks[0]?.title, item);
    assert.equal(stored?.tasks[0]?.status, "in_progress");
    assert.equal(stored?.tasks[0]?.source, "chat");

    const brief = await goals.buildGoalsBrief(5);
    assert.ok(brief && brief.includes("<open_goals>"), "brief renders open goals block");
    assert.ok(brief.includes(item), "brief names the next task");

    await goals.completeGoal(g1.id);
    const after = await goals.listOpenGoals(50);
    assert.ok(!after.some((g) => g.id === g1.id), "completed goal leaves the open list");
  });

  it("does not invent a goal from a plan that names none", async () => {
    const goals = await import("@/lib/goals/store");
    const before = (await goals.listOpenGoals(200)).length;
    const tasks = await goals.mirrorChatPlan(`thread_${uid()}`, [
      { content: `orphan-plan-${uid()}`, status: "open", activeForm: "Working" },
    ]);
    assert.equal(tasks.length, 0, "an unowned plan stays transcript-only");
    assert.equal((await goals.listOpenGoals(200)).length, before, "no goal was created");
  });

  it("adds a background run's steps under the goal it owns, and closes it", async () => {
    const goals = await import("@/lib/goals/store");
    const taskId = `task_${uid()}`;
    const item = `bg-plan-item-${uid()}`;
    const written = await goals.mirrorHeadlessPlan(taskId, "Test Task", [{ content: item, status: "in_progress" }]);
    assert.equal(written.length, 1);
    assert.equal(written[0]?.source, "secondary", "background steps are marked as such");

    const open = await goals.listOpenGoals(50);
    const goal = open.find((g) => g.taskId === taskId);
    assert.ok(goal, "the automation owns one goal");
    assert.equal(goal!.topic, "Test Task");
    assert.equal(goal!.tasks[0]?.title, item);

    await goals.syncHeadlessPlanDone(taskId);
    const after = await goals.listOpenGoals(50);
    assert.ok(!after.some((g) => g.taskId === taskId), "the goal closes on run completion");
  });

  it("partial sync closes finished steps without closing the goal", async () => {
    const goals = await import("@/lib/goals/store");
    const taskId = `task_${uid()}`;
    const doneItem = `bg-done-${uid()}`;
    const openItem = `bg-open-${uid()}`;
    await goals.mirrorHeadlessPlan(taskId, "Partial Task", [
      { content: doneItem, status: "in_progress" },
      { content: openItem, status: "pending" },
    ]);
    await goals.syncHeadlessPlanPartial(taskId, [
      { content: doneItem, status: "completed" },
      { content: openItem, status: "pending" },
    ]);
    const open = await goals.listOpenGoals(50).catch(() => []);
    const mine = open.filter((g) => g.taskId === taskId);
    assert.equal(mine.length, 1, "the goal stays open while a step is unfinished");
    const pending = mine[0]!.tasks.filter((t) => t.status === "open" || t.status === "in_progress");
    assert.equal(pending.length, 1, "only the unfinished step is still live");
    assert.equal(pending[0]!.title, openItem);
  });

  it("does not repeat a step inside a goal, but allows it in another goal", async () => {
    const goals = await import("@/lib/goals/store");
    const title = `shared-step-${uid()}`;
    const a = await goals.addGoal({ title: `goal-a-${uid()}` });
    const b = await goals.addGoal({ title: `goal-b-${uid()}` });

    const first = await goals.addGoalTask(a.goal.id, { title, source: "chat" });
    const repeat = await goals.addGoalTask(a.goal.id, { title: `  ${title.toUpperCase()}`, source: "chat" });
    assert.equal(first.created, true);
    assert.equal(repeat.created, false, "the same step is not added twice");
    assert.equal(repeat.task?.id, first.task?.id);

    const other = await goals.addGoalTask(b.goal.id, { title, source: "chat" });
    assert.equal(other.created, true, "a similar step belongs to its own goal");
  });

  it("never repeats a goal the user adds twice", async () => {
    const goals = await import("@/lib/goals/store");
    const title = `user-goal-${uid()}`;
    const first = await goals.addGoal({ title });
    const second = await goals.addGoal({ title: ` ${title} ` });
    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.equal(second.goal.id, first.goal.id);
  });

  it("upgrades a v1 flat store without losing goals", async () => {
    const goals = await import("@/lib/goals/store");
    const { readFile: read, writeFile: write, mkdir } = await import("node:fs/promises");
    const { existsSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { getDataDir } = await import("@/lib/data-dir");
    const file = join(getDataDir(), ".memory", "goals.json");
    const dir = join(getDataDir(), ".memory");
    if (!existsSync(dir)) await mkdir(dir, { recursive: true });
    const original = existsSync(file) ? await read(file, "utf-8") : null;
    try {
      const legacy = { version: 1, items: [{
        id: "goal_legacy_1", topic: "Legacy goal", lane: "chat", status: "open",
        source: "chat-todowrite", createdAt: 1, updatedAt: 1, contentHash: goals.goalHash("Legacy goal"),
      }] };
      await write(file, JSON.stringify(legacy), "utf-8");
      const listed = await goals.listOpenGoals(50);
      const legacyGoal = listed.find((g) => g.id === "goal_legacy_1");
      assert.ok(legacyGoal, "the v1 goal survives the upgrade");
      assert.deepEqual(legacyGoal!.tasks, [], "and gains an empty task list");
    } finally {
      if (original === null) await write(file, JSON.stringify({ version: 2, items: [] }), "utf-8");
      else await write(file, original, "utf-8");
    }
  });
});

describe("heartbeat engine decision (fix #4)", () => {
  it("fresh authorized-monitor findings proceed; repeats suppress as duplicates", async () => {
    const { decideHeartbeatFinding } = await import("@/lib/proactivity/heartbeat-decide");
    const topic = `hb-decide-${uid()}`;
    const first = await decideHeartbeatFinding({ topic, detail: "3 fresh Gmail threads about Saturday with a draft reply" });
    assert.equal(first.proceed, true, `fresh finding proceeds (${first.reasons.join("; ")})`);
    assert.equal(first.duplicate, false);

    const { recordHeartbeatFinding } = await import("@/lib/proactivity/heartbeat-brief");
    const rec = await recordHeartbeatFinding({ topic, detail: "3 fresh Gmail threads about Saturday with a draft reply", evidence: ["heartbeat monitor"] });
    assert.ok(rec && !rec.duplicate, "first record stored");

    const second = await decideHeartbeatFinding({ topic, detail: "3 fresh Gmail threads about Saturday with a draft reply" });
    assert.equal(second.duplicate, true, "identical repeat is a duplicate");
    assert.equal(second.proceed, false);
  });
});

describe("discovery sweep worthiness (fix #9)", () => {
  it("same hash is not worthy; new activity is", async () => {
    const { isDiscoveryWorthy } = await import("@/lib/scheduler/discovery");
    const base = { summary: "s", hash: "h1", recentFiles: [] as string[], rootEntries: 10, openGoals: 0 };
    assert.equal(isDiscoveryWorthy(base, "h1"), false, "identical sweep stays silent");
    assert.equal(isDiscoveryWorthy({ ...base, hash: "h2", recentFiles: ["documents/new.md"] }, "h1"), true, "new files wake the LLM");
    assert.equal(isDiscoveryWorthy({ ...base, hash: "h2", openGoals: 2 }, "h1"), true, "open goals wake the LLM");
    assert.equal(isDiscoveryWorthy({ ...base, hash: "h2" }, "h1"), false, "hash-only drift without activity stays silent");
  });
});

describe("repaired tool schemas (fix #7)", () => {
  it("schedule_task exposes done-criteria, timing, and permission fields", async () => {
    const { createPiAgentTools } = await import("@/lib/pi/agent-tools");
    const tools = createPiAgentTools({ threadId: "test-schema" }) as any;
    const scheduleShape = tools.schedule_task.inputSchema.shape;
    for (const field of ["doneCriteria", "condition", "deliverablePath", "hour", "minute", "weekdays", "monthDay", "permissions"]) {
      assert.ok(scheduleShape[field], `schedule_task schema must expose ${field}`);
    }
    assert.match(tools.schedule_task.description, /ONE-SHOT READS ARE NOT SCHEDULES/);
    assert.match(tools.schedule_task.description, /only runs while Qube is open/);
  });

  it("update_heartbeat note accepts structured topic/evidence/draft/fileRefs", async () => {
    const { createPiAgentTools } = await import("@/lib/pi/agent-tools");
    const tools = createPiAgentTools({ threadId: "test-schema" }) as any;
    const noteShape = tools.update_heartbeat.inputSchema.shape;
    for (const field of ["topic", "evidence", "draft", "fileRefs", "deadline"]) {
      assert.ok(noteShape[field], `update_heartbeat schema must expose ${field}`);
    }
    assert.match(tools.update_heartbeat.description, /Lane B/);
  });
});

describe("background prompt lanes + headless plan (fix #2/#3)", () => {
  it("heartbeat prompt authorizes Lane B prep; scheduled prompt keeps approval semantics", async () => {
    const { buildPiTaskSystemPrompt } = await import("@/lib/pi/task-runner");
    const perms = { runCommands: true, destructiveCommands: false, externalFiles: false, webAccess: true };
    const hb = buildPiTaskSystemPrompt({ id: "heartbeat", type: "heartbeat", name: "Heartbeat", instructions: "Watch.", schedule: { kind: "interval", intervalMinutes: 30 }, enabled: true, permissions: perms, createdAt: 0, updatedAt: 0, lastRunAt: null, nextRunAt: 0 } as any);
    assert.match(hb, /Lane B/);
    assert.match(hb, /TodoWrite\(headless plan\)/);
    assert.match(hb, /do NOT create schedules from here/);
    const st = buildPiTaskSystemPrompt({ id: "t", type: "scheduled", name: "Report", instructions: "Send report.", schedule: { kind: "interval", intervalMinutes: 60 }, enabled: true, permissions: perms, createdAt: 0, updatedAt: 0, lastRunAt: null, nextRunAt: 0 } as any);
    assert.match(st, /Done criteria first/);
    assert.match(st, /Your instructions .* ARE your authorization/);
  });
});
