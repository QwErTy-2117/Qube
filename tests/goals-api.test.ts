/**
 * The Goals page contract: list, add (never twice), tick, add/remove steps,
 * delete. Driven through the real route handlers.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.QUBE_DATA_DIR ??= mkdtempSync(join(tmpdir(), "qube-goals-api-test-"));

import { GET, POST } from "@/app/api/goals/route";
import { DELETE, GET as GET_ONE, PATCH } from "@/app/api/goals/[id]/route";

const uid = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

function post(body: unknown): Promise<Response> {
  return POST(
    new Request("http://localhost/api/goals", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }) as never,
  );
}

function patch(id: string, body: unknown): Promise<Response> {
  return PATCH(
    new Request(`http://localhost/api/goals/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }) as never,
    { params: Promise.resolve({ id }) },
  );
}

async function list(): Promise<Array<Record<string, any>>> {
  const payload = await (await GET()).json();
  return payload.goals as Array<Record<string, any>>;
}

describe("goals API", () => {
  it("adds a described goal and lists it", async () => {
    const title = `Ship the ${uid()} report`;
    const res = await post({ title, doneCriteria: "Sent to the team" });
    assert.equal(res.status, 201);
    const payload = await res.json();
    assert.equal(payload.created, true);
    assert.equal(payload.goal.topic, title);
    assert.deepEqual(payload.goal.tasks, []);

    const goals = await list();
    assert.ok(goals.some((g) => g.id === payload.goal.id));
  });

  it("returns the existing goal instead of creating a duplicate", async () => {
    const title = `Duplicate guard ${uid()}`;
    const first = await (await post({ title })).json();
    const secondRes = await post({ title: `  ${title.toUpperCase()} ` });
    assert.equal(secondRes.status, 200, "a merge is not a creation");
    const second = await secondRes.json();
    assert.equal(second.created, false);
    assert.equal(second.goal.id, first.goal.id);

    const goals = await list();
    const matching = goals.filter((g) => g.topic.toLowerCase() === title.toLowerCase());
    assert.equal(matching.length, 1, "only one row for the goal");
  });

  it("rejects an empty or oversized title", async () => {
    assert.equal((await post({ title: "   " })).status, 400);
    assert.equal((await post({ title: "x".repeat(201) })).status, 400);
    assert.equal((await post({})).status, 400);
  });

  it("ticks a goal off and drops it from the live list", async () => {
    const added = await (await post({ title: `Tick me ${uid()}` })).json();
    const res = await patch(added.goal.id, { action: "set_status", status: "done" });
    assert.equal(res.status, 200);
    const goals = await list();
    assert.ok(!goals.some((g) => g.id === added.goal.id), "a done goal is not live");
  });

  it("adds a step under a goal without repeating it", async () => {
    const added = await (await post({ title: `Steps ${uid()}` })).json();
    const first = await (await patch(added.goal.id, { action: "add_task", title: "Book the room" })).json();
    assert.equal(first.created, true);
    const repeat = await (await patch(added.goal.id, { action: "add_task", title: "book the room" })).json();
    assert.equal(repeat.created, false);
    assert.equal(repeat.task.id, first.task.id);

    const one = await (
      await GET_ONE(new Request(`http://localhost/api/goals/${added.goal.id}`) as never, {
        params: Promise.resolve({ id: added.goal.id }),
      })
    ).json();
    assert.equal(one.goal.tasks.length, 1);
  });

  it("moves a step and removes it again", async () => {
    const added = await (await post({ title: `Step status ${uid()}` })).json();
    const task = await (await patch(added.goal.id, { action: "add_task", title: "Draft it" })).json();

    assert.equal((await patch(added.goal.id, { action: "set_task_status", taskId: task.task.id, status: "done" })).status, 200);
    const one = await (
      await GET_ONE(new Request("http://localhost") as never, { params: Promise.resolve({ id: added.goal.id }) })
    ).json();
    assert.equal(one.goal.tasks[0].status, "done");

    assert.equal((await patch(added.goal.id, { action: "remove_task", taskId: task.task.id })).status, 200);
    const after = await (
      await GET_ONE(new Request("http://localhost") as never, { params: Promise.resolve({ id: added.goal.id }) })
    ).json();
    assert.equal(after.goal.tasks.length, 0);
  });

  it("validates actions and reports a missing goal", async () => {
    const added = await (await post({ title: `Validation ${uid()}` })).json();
    assert.equal((await patch(added.goal.id, { action: "set_status", status: "nonsense" })).status, 400);
    assert.equal((await patch(added.goal.id, { action: "add_task" })).status, 400);
    assert.equal((await patch(added.goal.id, { action: "nope" })).status, 400);
    assert.equal((await patch("goal_missing", { action: "set_status", status: "done" })).status, 404);
    assert.equal(
      (
        await GET_ONE(new Request("http://localhost") as never, {
          params: Promise.resolve({ id: "goal_missing" }),
        })
      ).status,
      404,
    );
  });

  it("deletes a goal", async () => {
    const added = await (await post({ title: `Delete me ${uid()}` })).json();
    const res = await DELETE(new Request("http://localhost", { method: "DELETE" }) as never, {
      params: Promise.resolve({ id: added.goal.id }),
    });
    assert.equal(res.status, 200);
    assert.ok(!(await list()).some((g) => g.id === added.goal.id));
    assert.equal(
      (
        await DELETE(new Request("http://localhost", { method: "DELETE" }) as never, {
          params: Promise.resolve({ id: added.goal.id }),
        })
      ).status,
      404,
    );
  });
});
