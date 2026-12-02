/**
 * The durable path must not be a configuration where background results vanish.
 * These drive the real announcement ledger: claim, state, verify, release.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// This suite claims from the global announcement ledger, which is shared by
// every file in a run. Give it its own data directory so it cannot take an item
// another suite seeded and asserted on. (`announcements.ts` resolves its path
// per call, so an override here is real isolation.)
process.env.QUBE_DATA_DIR = mkdtempSync(join(tmpdir(), "qube-durable-delivery-"));

import { claimDurableDelivery, formatDeliveryPrompt, replyTextFromEntry } from "@/lib/pi/durable-delivery";
import {
  getPendingAnnouncementsForThread,
  recordAnnouncement,
} from "@/lib/scheduler/announcements";

const uid = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

async function seed(text: string) {
  const id = uid();
  const rec = await recordAnnouncement({
    taskId: `task_${id}`,
    taskName: `Report ${id}`,
    output: text,
  });
  assert.ok(rec, "the ledger accepted the result");
  return { id, text, rec: rec! };
}

describe("durable delivery ledger", () => {
  it("claims pending results for the conversation", async () => {
    const threadId = `thread_durable_${uid()}`;
    const item = await seed(`The ${uid()} report is ready.`);

    const delivery = await claimDurableDelivery({ threadId, role: "main" });
    assert.ok(
      delivery.claimed.some((entry) => entry.id === item.rec.id),
      "the pending item was claimed",
    );

    const prompt = formatDeliveryPrompt(delivery.claimed);
    assert.match(prompt, /Background results to deliver/);
    assert.match(prompt, /<pending_announcements>/);
    assert.match(prompt, /never a second greeting/);
  });

  it("marks an item delivered only when the reply states it", async () => {
    const threadId = `thread_durable_${uid()}`;
    const item = await seed(`The ${uid()} budget review is ready.`);

    const delivery = await claimDurableDelivery({ threadId, role: "main" });
    const mine = delivery.claimed.find((entry) => entry.id === item.rec.id);
    assert.ok(mine);

    await delivery.finalize(item.text);
    const stillPending = await getPendingAnnouncementsForThread(10, threadId);
    assert.ok(!stillPending.some((entry) => entry.id === item.rec.id), "a stated item leaves the queue");
  });

  it("keeps an item pending when the reply never mentions it", async () => {
    const threadId = `thread_durable_${uid()}`;
    const item = await seed(`The ${uid()} travel plan is ready.`);

    const delivery = await claimDurableDelivery({ threadId, role: "main" });
    assert.ok(delivery.claimed.some((entry) => entry.id === item.rec.id));

    await delivery.finalize("Here is something unrelated.");
    const pending = await getPendingAnnouncementsForThread(10, threadId);
    assert.ok(pending.some((entry) => entry.id === item.rec.id), "an unstated item stays pending");
  });

  it("releases the claim after a failed turn", async () => {
    const threadId = `thread_durable_${uid()}`;
    const item = await seed(`The ${uid()} migration finished.`);

    const delivery = await claimDurableDelivery({ threadId, role: "main" });
    assert.ok(delivery.claimed.some((entry) => entry.id === item.rec.id));

    await delivery.release();
    const pending = await getPendingAnnouncementsForThread(10, threadId);
    assert.ok(pending.some((entry) => entry.id === item.rec.id), "a failed turn does not swallow the news");
  });

  it("never claims for a background conversation", async () => {
    const threadId = `thread_durable_${uid()}`;
    const item = await seed(`The ${uid()} nightly check is done.`);

    const delivery = await claimDurableDelivery({ threadId, role: "secondary" });
    assert.deepEqual(delivery.claimed, []);
    const pending = await getPendingAnnouncementsForThread(10, threadId);
    assert.ok(pending.some((entry) => entry.id === item.rec.id), "delivery belongs to the conversation");
  });

  it("reads the visible reply out of a durable entry", () => {
    const entry = {
      model: [
        { content: [{ type: "thinking", thinking: "hmm" }] },
        { content: [{ type: "text", text: "The report " }, { type: "text", text: "is ready." }] },
      ],
    };
    assert.equal(replyTextFromEntry(entry), "The report is ready.");
    assert.equal(replyTextFromEntry(null), "");
    assert.equal(replyTextFromEntry({ model: "nope" }), "");
  });
});
