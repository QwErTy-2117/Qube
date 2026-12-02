/**
 * Session roles for the Pi harness.
 *
 * Qube has exactly one user-facing conversation: the main session. Everything
 * else — scheduled runs, the periodic check-in, delegated research — runs in a
 * secondary session that the user never sees and cannot address.
 *
 * The role decides what a turn is allowed to know. Injecting background state
 * into the main session is what made a plain "hi" wait on heartbeat, schedule
 * and suggestion upkeep: the model was handed work that did not belong to the
 * conversation and dutifully started it. Secondary sessions get that state
 * instead; the main session only learns about it through a delivered message.
 */

export type SessionRole = "main" | "secondary";

export const MAIN_SESSION_ROLE = "main" as const satisfies SessionRole;
export const SECONDARY_SESSION_ROLE = "secondary" as const satisfies SessionRole;

export function isSessionRole(value: unknown): value is SessionRole {
  return value === MAIN_SESSION_ROLE || value === SECONDARY_SESSION_ROLE;
}

/**
 * Roles are a closed set, so anything unrecognised falls back to the safe
 * answer: a turn nobody labelled is a conversation turn, not a background one.
 */
export function resolveSessionRole(value: unknown): SessionRole {
  return value === SECONDARY_SESSION_ROLE ? SECONDARY_SESSION_ROLE : MAIN_SESSION_ROLE;
}

export function isMainSession(role: SessionRole): boolean {
  return role === MAIN_SESSION_ROLE;
}

/** Background briefs: the state a session must continue on its own. */
export function allowsBackgroundContext(role: SessionRole): boolean {
  return role === SECONDARY_SESSION_ROLE;
}

/** Delivery briefs: what the user has been told, or still needs to be told. */
export function allowsDeliveryContext(role: SessionRole): boolean {
  return role === MAIN_SESSION_ROLE;
}
