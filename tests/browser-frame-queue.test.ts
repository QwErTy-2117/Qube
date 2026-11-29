import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createFrameQueue } from "../lib/browser/frame-queue";

const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

describe("browser frame queue", () => {
  it("keeps one decode in flight and only the newest waiting frame", async () => {
    const drawn: string[] = [];
    const pending: Array<() => void> = [];
    const queue = createFrameQueue<string>(
      (frame) =>
        new Promise<void>((resolve) => {
          drawn.push(frame);
          pending.push(resolve);
        })
    );

    queue.offer("a");
    assert.deepEqual(drawn, ["a"], "the first frame draws immediately");
    assert.equal(queue.busy(), true);

    queue.offer("b");
    queue.offer("c");
    assert.deepEqual(drawn, ["a"], "a waiting frame does not decode in parallel");

    pending[0]();
    await tick();
    assert.deepEqual(drawn, ["a", "c"], "the newest waiting frame wins, b is dropped");

    pending[1]();
    await tick();
    assert.equal(queue.busy(), false);
    queue.stop();
  });

  it("drops the waiting frame on stop and ignores later offers", async () => {
    const drawn: string[] = [];
    const pending: Array<() => void> = [];
    const queue = createFrameQueue<string>(
      (frame) =>
        new Promise<void>((resolve) => {
          drawn.push(frame);
          pending.push(resolve);
        })
    );

    queue.offer("a");
    queue.offer("b");
    queue.stop();
    pending[0]();
    await tick();
    queue.offer("c");
    await tick();

    assert.deepEqual(drawn, ["a"]);
    assert.equal(queue.busy(), false);
  });

  it("recovers after a decode error and reports it once", async () => {
    const drawn: string[] = [];
    const errors: unknown[] = [];
    const queue = createFrameQueue<string>(
      async (frame) => {
        if (frame === "bad") throw new Error("decode failed");
        drawn.push(frame);
      },
      (error) => errors.push(error)
    );

    queue.offer("bad");
    await tick();
    queue.offer("good");
    await tick();

    assert.deepEqual(drawn, ["good"]);
    assert.equal(errors.length, 1);
    assert.equal(queue.busy(), false);
    queue.stop();
  });
});
