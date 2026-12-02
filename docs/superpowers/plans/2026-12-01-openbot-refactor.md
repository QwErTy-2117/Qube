# Qube → single-session personal assistant (openbot-style)

Status: in progress. Started 2026-12-01.

## Non-negotiables

- **One user-facing session.** The main chat is the only conversation the user
  sees. Background work runs in secondary sessions and reaches the user as a
  delivered message.
- **The main turn never does background work.** No heartbeat, schedule, work
  ledger, approval or suggestion state in the conversation's context.
- **No narration.** Shortest complete answer; results, failures and needed
  approvals only. On error, work it out instead of announcing the next step.
- **No builds for testing.** Verification is `tsc --noEmit` plus `npm test`.
- **Work is done in this session**, not delegated to subagents.
- **openbot is the visual reference** (licensed use confirmed by the owner);
  opencode is the reference for first-run mechanics.
- Reference checkouts: `/tmp/opencode/qube-openbot-reference` (5dc3593,
  v0.81.3) and `/tmp/opencode/qube-opencode-reference` (20cd1c12).

## Workstreams

### A. Session engine + agent prompt — *landed (core)*

| Requirement | Where | Evidence |
|---|---|---|
| Main vs secondary roles | `lib/pi/session-role.ts` | `tests/session-role.test.ts` |
| Role decides injected briefs | `lib/pi/memory-context.ts` (`selectContextBlocks`) | `tests/session-role.test.ts` |
| Delivery and background briefs split | `lib/proactivity/heartbeat-brief.ts` (`buildDeliveryBrief`, `buildBackgroundBrief`) | `tests/announcements.test.ts` |
| The chat runs as the main session | `app/api/chat/route.ts`, `lib/pi/harness.ts` | `tests/session-context-isolation.test.ts` |
| No narration, hand off background work | `lib/pi/system-prompt.ts` (`One conversation, one job`, `Answer style`, `Background session`) | `tests/follow-through.test.ts` |
| Goals never repeat; tasks live under goals | `lib/goals/store.ts` | `tests/agent-proactivity.test.ts` |
| v1 goal store migrates without data loss | `lib/goals/store.ts` | `tests/agent-proactivity.test.ts` |
| Agent can add goals/steps | `lib/pi/agent-tools.ts` (`manage_goals`) | `tests/goals-tool.test.ts` |
| Chat plans attach to a goal | `lib/pi/tools.ts` (TodoWrite `goal`), `mirrorChatPlan` | `tests/agent-proactivity.test.ts` |
| Background steps land under their goal | `mirrorHeadlessPlan`, `syncHeadlessPlan*` | `tests/agent-proactivity.test.ts` |
| Goals page contract | `app/api/goals/route.ts`, `app/api/goals/[id]/route.ts` | `tests/goals-api.test.ts` |

Open in A: a secondary session's result is delivered as prompt text that the
main agent states; persisting it as a chat message needs the runtime to
subscribe to new messages (workstream C).

### B. Sidebar, navigation, pages — *landed (structure)*

| Requirement | Where | Evidence |
|---|---|---|
| Reference geometry: 280 default, 128–400, 88px rail | `lib/shell/sidebar-store.ts`, `components/shell/app-sidebar.css` | `tests/app-shell.test.ts` |
| Drag-resize + collapse threshold | `components/shell/app-sidebar.tsx` | same |
| Black hover label on every row | `components/shell/app-sidebar.css` (`.app-sidebar-label`) | CSS, manual |
| Mascot is the chat entry point | `components/shell/app-sidebar.tsx` (logo → `/`) | same |
| Animated glyphs: boxes rise, checklist writes, vault opens | `components/shell/sidebar-icons.tsx` + CSS | manual |
| Apps page (connectors out of the popup) | `app/apps/page.tsx`, `components/pages/apps-page.tsx` | `tests/app-shell.test.ts` |
| Schedule page | `app/schedule/page.tsx`, `components/pages/schedule-page.tsx` | same |
| Goals page (tick, expand, add, agent tasks, empty state) | `app/goals/page.tsx`, `components/pages/goals-page.tsx` | same + `tests/goals-api.test.ts` |
| Vault page | `app/vault/page.tsx`, `components/pages/vault-page.tsx` | same |
| One conversation, one URL; no new-chat reset | `components/chat/chat-route.tsx`, `app/chat/[id]/page.tsx` | same |
| Chat is the landing view | `app/page.tsx` + `Base` renders chat for `/` | same |
| Multi-thread sidebar removed | deleted `qube-sidebar.tsx`, `chat-search-dialog.tsx`, `lib/chat/thread-store.ts` | `tsc` |

Open in B: the page interiors are the existing Qube tabs, not yet restyled to the
reference's marketplace/settings look (workstreams D/F/G); settings is still a
dialog until G lands its page.

### C. Chat UI + composer — *partially landed*

| Requirement | Where | Evidence |
|---|---|---|
| Message bubbles + 18px radius + 720px max | `components/chat/message-bubble.tsx`, `base.tsx` | `tests/chat-bubbles.test.ts` |
| Agent avatar in the author gutter | `AgentGutter` in `message-bubble.tsx` | same |
| Copy / regenerate actions on hover | `AssistantActionBar` in `base.tsx` | same |
| **Typing bubble: 3 dots, bubble-shaped, never expandable, no steps, no "working on it"** | `TypingBubble` / `WorkingBubble` | `tests/chat-bubbles.test.ts` (asserts no button/details/onClick, exactly 3 dots, `role="status"`) |
| Inline "Working" shimmer removed | `base.tsx` (`indicator` → null, `AssistantWorkingIndicator` deleted) | same |
| Empty state with mascot and proposals | `components/chat/chat-empty-state.tsx` | manual; replaces random greetings |
| Context display above the composer, no new-chat | `components/chat/context-usage.tsx` (plain chip, not the island) | manual |
| Composer notice for a missing provider | `components/chat/composer-notice.tsx` | manual |
| Question card in the agent family (avatar, 18px radius, stays open) | `components/assistant-ui/question-panel.tsx` | `tests/chat-cards.test.ts` |
| Permission card in the agent family, allow once / always / deny kept | `components/assistant-ui/permission-prompt.tsx` | `tests/chat-cards.test.ts` |
| Compaction appears as a timeline entry, not a popover | `components/assistant-ui/tools/compaction-notice.tsx` | existing, verified inline |
| Unread badge + mark-as-read + window title | `lib/shell/unread-store.ts`, `components/chat/unread-watcher.tsx`, sidebar dot | `tests/chat-cards.test.ts` |
| Model selector compressed, in the chat header, far right | `components/chat/chat-title.tsx` (`ChatHeader`) + `ModelPicker` | `tests/chat-bubbles.test.ts` |
| Composer add menu (file, mention, command) | `components/chat/composer-add-menu.tsx` | same |
| Agent chrome never used | — | `SessionUsage` no longer imported by the chat header |

| Reactions on any message | `lib/chat/reactions.ts`, `components/chat/message-reactions.tsx` | `tests/reactions.test.ts` |

C is complete. The composer's add menu replaces the bare paperclip (file,
@-mention, /-command), and the Lexical editor stays underneath.

### D. Goals + Schedule pages — *engine ready, UI not started*
`/api/goals` is in place. Schedule page reuses `lib/scheduler/*`.

### E. Providers — *landed (page)*

| Requirement | Where | Evidence |
|---|---|---|
| 15 most popular API providers, justified | `lib/providers/catalog.ts` (header cites Menlo 2026, SO 2026, OpenRouter) | `tests/providers-catalog.test.ts` |
| No default provider | page has no default concept; `connection.ts` never writes one | same |
| Subscription circles with usage left, hover, click | `ProviderMark.tsx` (`UsageCircle`) | same + `app/api/providers/usage` |
| Circle reused as the connected row's icon | `ProvidersPage` passes `UsageCircle size=36 interactive=false` | same |
| Connected section, then other providers | `ProvidersPage` | same |
| Custom provider flow with model discovery | `CustomProviderDialog` + `/api/providers/models` | `tests/providers-catalog.test.ts` (draft/id/upsert) |
| Explicit back navigation | `ProviderDetail` → "All providers" | same |
| Usage display per plan window | `app/api/providers/usage/route.ts` | graceful fallback asserted by shape |
| Meta Llama excluded on evidence | catalog header (first-party API wound down Jul 2026) | same |

| Anthropic + Azure are real transports | `lib/pi/model-client.ts` (`createAnthropic`, `createAzure`, both factories) | `tests/model-client-transports.test.ts` |
| Base URL is editable on the provider page (Azure needs it) | `ProvidersPage` detail | `tests/providers-catalog.test.ts` |

E is complete: every catalog transport has a client branch. Claude is read-only
for usage (a local Claude Code login); ChatGPT sign-in lives on `/settings` →
Providers.

### F. Apps marketplace — *landed (marketplace)*

| Requirement | Where | Evidence |
|---|---|---|
| Connectors renamed to Apps | sidebar, page title, settings tab removed | `tests/app-shell.test.ts`, `tests/apps-marketplace.test.ts` |
| Marketplace: search, categories, cards, detail subpage, back | `components/apps/apps-page.tsx` | same |
| Composio stays the backend | `/api/connectors/{list,link,status,disconnect}` reused | same |
| GitHub as a GitHub App, Composio GitHub removed | `lib/apps/github.ts` (device flow), `app/api/apps/github/route.ts`, hidden in catalog | `tests/apps-marketplace.test.ts` |
| Telegram connector | `lib/apps/telegram.ts` (getMe validation, 0600 token, sendMessage), `app/api/apps/telegram/route.ts` | same |
| Skills removed from settings | `settings-dialog.tsx`; `skills-tab.tsx` deleted | `tsc` + grep |
| Connectors/Tasks/Vault no longer duplicated in settings | tabs and their state removed; deep links route to `/apps`, `/schedule`, `/vault` | same |

Open in F: WhatsApp needs a local messaging bridge (Baileys-class) that Qube does
not ship, so its detail page says so instead of offering a dead connection.
openbot ships 258 plugin manifests; Qube lists Composio's live toolkit catalog
plus its three local apps rather than vendoring that manifest set.

### G. Settings, notifications, voice — *landed (page, notifications, voice)*

| Requirement | Where | Evidence |
|---|---|---|
| Settings is a page, not a popup | `app/settings/page.tsx`, `components/settings/settings-page.tsx`, sidebar links to it | `tests/settings-preferences.test.ts` |
| General: appearance, motion, send shortcut | `GeneralSection` | same |
| Notifications: master, preview, per-category matrix | `NotificationsSection` + `lib/settings/preferences.ts` | `tests/settings-preferences.test.ts` |
| OS notifications for message / question / permission | `lib/notifications/desktop.ts`, `lib/notifications/pending.ts` | preferences tests + wiring |
| Permission actions (Allow / Deny / Open) | action types in `desktop.ts`, answered via `/api/permission/respond` | same |
| Voice: replies read out loud, speed, voice | `components/chat/voice-watcher.tsx`, `VoiceSection` | same |
| Voice is plain back-and-forth, no audio on messages | `VoiceWatcher` (speechSynthesis only) | same |
| Keyboard reference | `KeyboardSection` | same |
| Agents: name, about, personality | `AgentsSection` writes the keys the runtime already reads | same |
| Providers reachable from settings | `ProvidersSection` links to `/providers` | same |
| Dynamic island / agent dock excluded | not built; the chat header uses a plain context chip | `tests/chat-bubbles.test.ts` |

| Advanced: startup, allowed folders, clears, legal, hard reset | `AdvancedSection` in `settings-page.tsx` | `tests/settings-page.test.ts` |
| ChatGPT subscription still reachable | `ChatGPTPreferencesCard` on the Providers section | same |

| MCP servers, inline on the page | `components/settings/mcp-section.tsx` | `tests/settings-page.test.ts` (parsers unit-tested) |
| Manual update check | `AdvancedSection` → `checkForUpdates` | same |
| **The settings popup is deleted** | `components/shared/settings-dialog.tsx` removed; no hidden mount | `tests/architecture-boundaries.test.ts` |

G is complete: `/settings` is the only settings surface, and no popup remains in
the app. Voice uses the system speech synthesis (voice list, rate, no servers)
rather than openbot's downloadable voice models — Qube is local-first and has no
voice-server concept.

### H. Browser + mascot — *landed (dock and 2D mascot)*

| Requirement | Where | Evidence |
|---|---|---|
| Collapsed browser: small rounded card with subtle border | `components/workspace/AgentBrowserDock.tsx` (208×124) | `tests/browser-mascot.test.ts` |
| Hover darkens it and says "Open the agent browser" | same (`bg-black/45` overlay) | same |
| Sits under the goals card on the far right | `base.tsx` (`top-[76px] right-4`, after `<GoalsPanel/>`) | same |
| Opens in the chat's own space, not full-screen | `BrowserPanel` (sibling with `style={{width}}`, no `fixed inset-0`) | same |
| "Return to chat" control | `BrowserPanel` header → `setMinimized(true)` | same |
| Sidebar stays visible | panel is inside the chat column; sidebar is a sibling of the whole content | same |
| Mascot is 2D, not 3D | `components/mascot/qube-mascot.tsx` (inline SVG); `MascotMini`/`mascot-geometry` deleted, `three` + `@react-three/fiber` removed | same |
| Moods: idle, attentive, thinking, working, happy | same (`data-mood`, distinct eyes/dots/bob) | same |
| One-shot reactions from the bus | jump, spin, nod, giggle, tool, browser, done | same |
| Mascot beside bubbles and as the way home | `AgentGutter` (mood follows `isRunning`), sidebar logo → `/` | same |
| Reduced motion respected | `prefers-reduced-motion` block | same |

| Teach bar: type into the browser, into the same conversation | `components/workspace/BrowserTeachBar.tsx` | `tests/browser-mascot.test.ts` |
| Browser says whether Qube is still in it | status strip with the mascot (`BrowserPanel`) | same |

Open in H: a live tab strip would need a tabs endpoint over the browser sidecar
(the current session API exposes only one URL). The app logo (`public/logo.png`)
is still the old raster mark, and UI glyphs remain lucide with LobeHub brand
marks instead of Hugeicons (openbot itself uses LobeHub maker logos for
providers).

### I. Onboarding — *landed*

| Requirement | Where | Evidence |
|---|---|---|
| Full-screen, step-based flow (not a popup) | `components/onboarding/first-run.tsx` (`fixed inset-0`), old `onboarding-dialog.tsx` deleted | `tests/onboarding.test.ts` |
| Four steps: welcome/terms, model, apps, ready | same (`STEP_TITLES`) | same |
| Provider step reuses the real provider flow | `discoverModels` / `saveProviders` / `upsertProvider` from `lib/providers/connections` | same (asserts no re-implementation) |
| Apps step reuses the marketplace | first-run points at `/apps` with the same catalogue | same |
| Terms gate the first step | `disabled={step === 0 && !terms}` | same |
| Blue-label tour with a jumping mascot | `components/onboarding/tour.tsx` (`bg-[#2f7cf6]`, `qube-tour-hop`, `<QubeMascot/>`) | same |
| Tour points at real anchors | `data-tour` on sidebar, composer, goals, model, settings | same |
| Skip and remember | `qube-tour-completed` | same |
| Starts after onboarding, never again | `Base` mounts `FirstRun` → `Tour`; completion keys | same |

Open in I: opencode's wordmark playground (pin board, brick breaker) is not
reproduced — the mascot carries the welcome instead. The provider step reuses
the connection layer rather than embedding the Providers page itself.

### J. Harness cleanup + docs — *landed (cleanup and documentation)*

| Requirement | Where | Evidence |
|---|---|---|
| Dead multi-chat code removed | `qube-sidebar`, `chat-search-dialog`, `thread-store`, `thread-unread`, `thread-list`, `onboarding-dialog` deleted | `tests/docs.test.ts` |
| 3D renderer removed | `three`, `@react-three/fiber`, `@types/three` uninstalled | same |
| Role split documented | `docs/architecture.md` (Sessions) | `tests/docs.test.ts` |
| README rewritten for one conversation | `README.md` | same |
| Conversation guide rewritten | `docs/conversations.md` | same |
| Apps / providers guides updated | `docs/connectors.md`, `docs/ai-providers.md` | same |
| Every stale UI path fixed | `docs/automations.md`, `getting-started.md`, `troubleshooting.md`, `permissions-privacy.md`, `docs/README.md` | same |
| Legal text matches the product | `TERMS.md` (Connector/App definition, GitHub App, Telegram), `PRIVACY.md` §6.2–6.3 (direct apps, notifications, voice) | same |
| docs-site stays in sync | it renders `docs/`, `TERMS.md`, `PRIVACY.md` via `scripts/sync-content.mjs` | source files only |

| Durable path is role-aware | `lib/pi/durable-prompt.ts` (`buildDurableRolePrompt`), `durable-conversations.ts` (configure on create), `durable-stream.ts` (`role`) | `tests/durable-prompt.test.ts`, `tests/durable-threads.test.ts` |
| Provider record is not a UI type | `lib/providers/config.ts`; six importers repointed | `tests/architecture-boundaries.test.ts` |
| Layer boundary locked | `lib/**` and `app/api/**` never import `@/components/**` | same |

| Harness split: tools out of the loop | `lib/pi/tool-assembly.ts` (199 lines; base set fatal, layers best-effort, kernel last, validation never rewrites schemas) | `tests/harness-modules.test.ts` |
| Harness split: error classification | `lib/pi/provider-errors.ts` (98 lines, pure) | same |
| Harness shrank | `harness.ts` 1657 → 1432 lines | `wc -l` |

| Durable path has a delivery ledger | `lib/pi/durable-delivery.ts` (claim → state → verify → release), wired into `durable-stream.ts` | `tests/durable-delivery.test.ts` |

| Harness split: compaction | `lib/pi/turn-compaction.ts` (preflight + overflow recovery + transcript marker) | `tests/turn-compaction.test.ts` |
| Harness shrank again | `harness.ts` 1432 → 1373 lines | `wc -l` |

| Harness split: model wiring | `lib/pi/model-wiring.ts` (client resolution + provider options + cache key) | `tests/model-wiring.test.ts` |
| Harness shrank | `harness.ts` 1657 → 1348 lines (−19%) | `wc -l` |
| Logo is generated from one mark | `lib/brand/qube-mark.ts`, `scripts/build-logo.ts` → `public/logo.png`, `qube-mark.svg` | `file public/logo.png` |
| Reference icon set for chrome | `components/ui/glyphs.tsx` (`@hugeicons/react` + free icons) | `tests/app-shell.test.ts` |
| Live browser tab strip | `lib/browser/tabs-live.ts`, `components/workspace/BrowserTabStrip.tsx`, `browserActivateTab` in the kernel | `tests/browser-tabs.test.ts` |

Open in J: the streaming loop stays in `harness.ts` — it is the orchestration,
not a separable concern — and approvals are handled by
`lib/middleware/permission-middleware.ts`, which the loop calls rather than
reimplements. The tool layer, error classifier, delivery ledger, compaction and
model wiring are out.

| WhatsApp transport | `lib/apps/whatsapp.ts` (bridge contract, status, pair, send), `app/api/apps/whatsapp/route.ts`, `WhatsAppConnection` on the Apps page | `tests/apps-marketplace.test.ts` |

WhatsApp has no official bot API for personal accounts, so the transport is a
**bridge contract**: point `QUBE_WHATSAPP_BRIDGE_URL` at a local service that
keeps the session and Qube uses it. With no bridge configured the app says what
is missing rather than offering a connection that would fail — the same shape the
other transports use, so a bridge is configuration, not new UI.

| Hard constraints are executable | `tests/constraints.test.ts` — one conversation, no background context, no narration, no island/dock, no audio on messages, no default provider, skills out of settings, sidebar always mounted, local-only | 10 tests |

## Verification

- `tsc --noEmit`: clean.
- `npm test`: 1157 tests, 1157 pass (baseline before this work: 947 pass).
- The runner is sequential (`--test-concurrency=1`): several modules capture
  their file paths at import, so a parallel `hard-reset` test could delete a
  sibling's data directory between an assertion and its read.
- New suites: `session-role`, `session-context-isolation`, `goals-tool`,
  `goals-api`.

## Incident

The production build could not be used as a check (and is excluded by the
owner). It was additionally broken by a missing install of
`@lobehub/fluent-emoji`, a peer of `@lobehub/ui`; added to `package.json`. The
lobehub icon set is scheduled for replacement in workstream H/B.
