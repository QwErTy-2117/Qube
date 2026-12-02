# The conversation

Qube has one conversation. It is the app's home page, it keeps its history
forever, and there is no chat list, no "new chat" button and no thread to
switch to. Everything you ask is added to the same continuous session.

## Why one session

A personal assistant should remember what you asked yesterday without you
repeating it. Separate chats break that: each one starts from nothing, and the
assistant has to be reintroduced. One session removes the seams — the
conversation is the memory, and the model sees it in order.

## What stays in the conversation

Only the goals you state here. Qube answers from this conversation and your
saved memory, so a short question is a short answer.

Anything else — routines, the periodic check-in, scheduled runs, monitoring,
side research, follow-up chores — is handed to a **background session**. Those
sessions run out of sight with their own context. Two things follow from that:

- you never watch background work happen, and
- background work can never slow down a message you just sent.

When a background session has something you need, it reaches you as a message in
this conversation. It is stated once, in the same voice as the rest of the
reply, and the record of it is kept so it is never repeated.

## Goals and tasks

A **goal** is what you want done. A **task** is one step of it.

- You state a goal in the conversation ("get the tile quote approved"), or add
  one on the Goals page.
- Qube breaks it into tasks as it works, and those tasks appear under the goal
  on the Goals page.
- Ticking a goal off is yours. Ticking a task is either yours or Qube's, as it
  finishes each step.

Goals never repeat: adding one whose title matches an open goal merges into the
existing goal instead of creating a second. Similar tasks may exist under
different goals, but a task is never repeated inside the same goal.

## How a turn runs

1. Your message arrives with the conversation, your memory, and the delivered
   results from background sessions.
2. Qube answers, using tools when the job needs them — files, web, the browser,
   connected apps, the computer.
3. Sends, deletes and other sensitive actions go through an independent review;
   when it cannot decide, an approval card appears and waits for you.
4. The turn ends with the result. If you asked for a long job, it keeps going in
   a background session rather than holding this one open.

## Steering and stopping

Sending another message while Qube is working steers the current turn: the new
message joins the same conversation and the unfished work is re-aimed, not
restarted. Press stop (or `Esc`) to cancel; the transcript keeps what was done.

## Questions back

When Qube genuinely needs a decision it asks in a card above the composer, with
the choices it can see and a free-text answer. Questions are batched into one
card rather than asked one at a time, and the card stays until answered. The
same questions can reach you as a desktop notification when the window is not in
front of you.

## Approvals

Anything that leaves the machine, costs money, or destroys something waits for
approval when the reviewer is unsure. The card names the exact action and offers
once, always (for a directory you choose) and deny. Nothing has happened yet
when the card appears.

## Attachments

Drop files into the composer or paste them. Images are passed to models that
accept them; everything else is saved in the workspace and referenced from the
message, so the original is always findable. Pasted text over a couple of
thousand characters becomes a text attachment rather than filling the input.

## Voice

Two separate things, neither of which attaches audio to a message:

- **Dictation** turns speech into text in the composer, where you can correct it
  before sending.
- **Speaking replies** reads a finished answer out loud through the system
  voice. The transcript is unchanged.

Speed and voice live in Settings → Voice.

## Long conversations

Qube compacts automatically: when the context window fills, older turns are
summarised and the summary is framed as untrusted history. Your full history
stays on disk. The context meter above the composer shows how much of the window
the conversation is using, and a compaction entry appears in the timeline when
it happens.

## Helpers

For work that would flood the conversation — reading a large codebase, gathering
sources, reviewing a document — Qube spawns helpers in fresh, isolated contexts
and brings back a compressed result. Helpers never see the conversation, never
spawn further helpers, and cannot answer you directly.

## Related reading

- [Choose your AI](ai-providers.md)
- [Goals and automations](automations.md)
- [Permissions and privacy](permissions-privacy.md)
