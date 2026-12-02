/**
 * Reactions are a small local store; these pin the rules that keep it honest:
 * one emoji per click, removal on a second click, a bounded map, and a parser
 * that survives a corrupted value.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  REACTION_EMOJI,
  reactionsFor,
  parseReactions,
  toggleReaction,
} from "@/lib/chat/reactions";

describe("reactions", () => {
  it("offers a small fixed set", () => {
    assert.deepEqual([...REACTION_EMOJI], ["👍", "❤️", "🎉", "😄", "🤔", "😢"]);
  });

  it("adds then removes on a second click", () => {
    const one = toggleReaction({}, "msg_1", "👍");
    assert.deepEqual(reactionsFor(one, "msg_1"), ["👍"]);
    const back = toggleReaction(one, "msg_1", "👍");
    assert.deepEqual(reactionsFor(back, "msg_1"), []);
    assert.ok(!("msg_1" in back), "an empty message leaves no key");
  });

  it("keeps several reactions on one message", () => {
    let map = toggleReaction({}, "m", "👍");
    map = toggleReaction(map, "m", "🎉");
    assert.deepEqual(reactionsFor(map, "m"), ["👍", "🎉"]);
    assert.deepEqual(reactionsFor(map, "other"), []);
  });

  it("does not mutate the input map", () => {
    const before = { m: ["👍"] };
    const after = toggleReaction(before, "m", "❤️");
    assert.deepEqual(before, { m: ["👍"] });
    assert.deepEqual(after.m, ["👍", "❤️"]);
  });

  it("ignores junk input", () => {
    assert.deepEqual(parseReactions(null), {});
    assert.deepEqual(parseReactions("nope"), {});
    assert.deepEqual(parseReactions({ m: "👍" }), {});
    assert.deepEqual(parseReactions({ m: [123, "👍"] }), { m: ["👍"] });
    assert.equal(toggleReaction({}, "", "👍") instanceof Object, true);
    assert.deepEqual(toggleReaction({}, "", "👍"), {}, "no id, no reaction");
  });

  it("dedupes a stored list and caps it", () => {
    const parsed = parseReactions({ m: ["👍", "👍", "❤️"] });
    assert.deepEqual(parsed.m, ["👍", "❤️"]);
    const capped = parseReactions({ m: ["👍", "❤️", "🎉", "😄", "🤔", "😢", "🔥"] });
    assert.equal(capped.m!.length, 6);
  });

  it("bounds the number of messages it remembers", () => {
    let map = {};
    for (let i = 0; i < 260; i++) map = toggleReaction(map, `m_${i}`, "👍");
    assert.equal(Object.keys(map).length, 200, "old message ids are dropped");
    assert.ok(!("m_0" in map));
    assert.ok("m_259" in map);
  });
});
