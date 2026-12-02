"use client";

/**
 * Message reactions, kept on this machine.
 *
 * A reaction belongs to a message, and messages are stored in the local
 * transcript, so reactions are stored the same way: a small local map from
 * message id to the emoji it carries. There is no server, no account and no
 * sync — the point is to mark a moment in your own conversation.
 *
 * The store is bounded: old message ids are dropped once the map grows past
 * `MAX_MESSAGES`, so a long-lived conversation cannot grow it without limit.
 */

export const REACTION_EMOJI = ["👍", "❤️", "🎉", "😄", "🤔", "😢"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJI)[number];

export type ReactionMap = Record<string, string[]>;

export const REACTIONS_KEY = "qube-reactions";
const MAX_MESSAGES = 200;
const MAX_PER_MESSAGE = 6;

function isEmoji(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 8;
}

export function parseReactions(raw: unknown): ReactionMap {
  if (!raw || typeof raw !== "object") return {};
  const out: ReactionMap = {};
  for (const [messageId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue;
    const unique = [...new Set(value.filter(isEmoji))].slice(0, MAX_PER_MESSAGE);
    if (unique.length > 0) out[messageId] = unique;
  }
  return out;
}

/** Add or remove one emoji on a message. Returns a new map. */
export function toggleReaction(map: ReactionMap, messageId: string, emoji: string): ReactionMap {
  if (!messageId || !isEmoji(emoji)) return map;
  const current = map[messageId] ?? [];
  const has = current.includes(emoji);
  const next = has ? current.filter((entry) => entry !== emoji) : [...current, emoji].slice(0, MAX_PER_MESSAGE);
  const out: ReactionMap = { ...map };
  if (next.length === 0) delete out[messageId];
  else out[messageId] = next;
  return bound(out);
}

/** Keep the newest ids only. Insertion order is the access order here. */
function bound(map: ReactionMap): ReactionMap {
  const ids = Object.keys(map);
  if (ids.length <= MAX_MESSAGES) return map;
  const keep = ids.slice(ids.length - MAX_MESSAGES);
  const out: ReactionMap = {};
  for (const id of keep) out[id] = map[id]!;
  return out;
}

export function reactionsFor(map: ReactionMap, messageId: string): string[] {
  return map[messageId] ?? [];
}

export function readReactions(): ReactionMap {
  try {
    const raw = localStorage.getItem(REACTIONS_KEY);
    return raw ? parseReactions(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export function writeReactions(map: ReactionMap): void {
  try {
    localStorage.setItem(REACTIONS_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent("qube-reactions-changed"));
  } catch {}
}
