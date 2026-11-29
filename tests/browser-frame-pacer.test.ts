import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createFramePacer } from "../lib/browser/frame-pacer";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("browser frame pacer", () => {
  it("emits the first frame immediately and coalesces a burst to the newest", async () => {
    const out: number[] = [];
    const pacer = createFramePacer<number>((frame) => out.push(frame), 25);
    pacer.offer(1);
    assert.deepEqual(out, [1], "the first frame is not delayed");
    pacer.offer(2);
    pacer.offer(3);
    pacer.offer(4);
    await wait(60);
    assert.equal(out[0], 1);
    assert.equal(out.at(-1), 4, "the held frame is the newest, not a backlog");
    assert.ok(out.length <= 3, `expected at most 3 emissions, got ${out.length}`);
    pacer.stop();
  });

  it("drops a held frame on stop", async () => {
    const out: number[] = [];
    const pacer = createFramePacer<number>((frame) => out.push(frame), 100);
    pacer.offer(1);
    pacer.offer(2);
    pacer.stop();
    await wait(130);
    assert.deepEqual(out, [1]);
  });
});
