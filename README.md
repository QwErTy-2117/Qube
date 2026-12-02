# Qube

<p align="center">
  <img src="public/qube-demo.gif" alt="Qube demo" width="960">
</p>

<p align="center">
  <strong>An AI agent for anyone.</strong>
</p>

<p align="center">
  A free, open-source, local-first desktop assistant that does the work instead of just suggesting it — no terminal, no server to manage, no Qube subscription.
</p>

---

## What is Qube?

Qube is a personal assistant that lives on your computer. There is **one
conversation**, and it stays yours: no chat list, no threads to switch between,
no "new chat" button. You tell Qube what you want in plain language and it keeps
working on it — researching, writing documents and spreadsheets, organizing
files, driving a browser, and acting inside the apps you connect.

It is not a chatbot. Anything that is not about what you just asked goes to a
**background session**: routines, the periodic check-in, scheduled runs,
monitoring, side research. Those run out of sight, with their own context, so a
short question is answered immediately instead of waiting on unrelated upkeep.
When a background session has something you need, it reaches you as a message.

Qube itself runs on your machine, and your files, conversation and settings stay
there — what you ask is sent to the AI provider you choose.

You bring the AI. Qube doesn't ship with a model — sign in with a ChatGPT
subscription, pick one of the fifteen most-used API providers (OpenAI, Anthropic,
Google, DeepSeek, xAI, Mistral, Groq, OpenRouter, Together, Fireworks,
Perplexity, Cohere, Azure OpenAI, Ollama, LM Studio), add any OpenAI-compatible
endpoint of your own, or run a local model. You only ever pay your AI provider.

## The app is six places

- **The conversation** (`/`) — the only chat there will ever be.
- **Apps** — the marketplace of services Qube can act in.
- **Providers** — the accounts Qube thinks with, with subscription usage circles.
- **Schedule** — routines, reminders and the calendar.
- **Goals** — what you want done, and the steps Qube is taking toward it.
- **Vault** — cards, logins and contacts, encrypted on this machine.

Settings, sound and voice, notifications and keyboard shortcuts are pages too,
and every one of them can be reached from the sidebar that stays visible
throughout.

## What you can do with it

- **Finish real work, not just talk about it.** Ask for a tailored CV and
  cover letter, an insurance comparison with the math shown, or a folder of
  invoices totaled into a spreadsheet — and get actual files back.
- **Get real Office documents.** Properly formatted `.docx`, `.pptx` and
  `.xlsx` files (with live spreadsheet formulas), plus Markdown, CSV, PDFs
  and images, organized in a tidy local workspace and shown as file cards.
- **Give it goals and forget about them.** A goal is what you want; Qube breaks
  it into tasks, works them in the background, and ticks them off where you can
  see the progress without asking.
- **Research without a dozen tabs.** Qube searches, reads pages, and returns
  short sourced answers with citations — and opens a watchable browser for
  forms, bookings and tracking. Folded down it is a small live preview under the
  goals card; opened, it takes the right side of the chat with a way straight
  back.
- **Work inside your apps.** Connect mail, calendar and Drive, chat, project
  trackers, code hosts and more from the Apps marketplace. GitHub uses Qube's own
  GitHub App, Telegram uses a bot you own, and everything else connects through
  Composio. Sends and creates are double-checked and wait for your approval when
  in doubt; read-only lookups don't.
- **Let it remember and keep watch.** It remembers your preferences and projects
  across restarts, learns reusable playbooks, and runs scheduled tasks and a
  periodic check-in while the app is open.
- **Talk to it.** Replies can be read out loud, and the composer takes dictation.
  Voice is a plain back-and-forth: nothing is attached to your messages.
- **Hear about it when you are elsewhere.** Desktop notifications cover a
  finished reply, a question and an approval request — and on systems that
  support actions, an approval can be allowed or denied straight from the
  notification.
- **Keep your secrets on your machine.** Vault stores payment cards, logins and
  contacts, encrypted at rest with a per-install key, never synced or sent to any
  server.

## Quickstart

1. **Download** the installer for your platform from the
   [Releases page](https://github.com/QwErTy-2117/Qube/releases) — Windows
   (`.exe`/`.msi`), macOS (`.dmg`/`.zip`), or Linux (`.deb`/`.rpm`) — and
   install it like any desktop app. No Node.js or terminal needed.
2. **Open Qube.** First run is a short full-screen flow: your name and the
   terms, one provider to think with, then a look at the apps you can connect. A
   five-label tour points out where everything lives afterwards.
3. **Say what you want.** For example:

   > *“Research good first bikes for a 6-year-old under €150 and give me a short sourced comparison with three options.”*

   Qube searches and reads pages on its own and comes back with a cited answer —
   no setup beyond choosing an AI.

**A couple of prerequisites worth knowing:** browser automation needs a
Chromium-based browser installed (Chrome/Chromium, or Edge on Windows);
generating real Office files works best with Python 3 + pip on the machine.
Full details in [Getting started](docs/getting-started.md).

## Documentation

Read the documentation website at
**[qwerty-2117.github.io/Qube](https://qwerty-2117.github.io/Qube/)**, or
browse the same pages directly in [`docs/`](docs/README.md) on GitHub.

**Start here**

- [Getting started](docs/getting-started.md) — install, first run, first task
- [Choose your AI](docs/ai-providers.md) — subscriptions, API keys, local models
- [The conversation](docs/conversations.md) — one session, goals, questions, compaction

**Guides**

- [Files and the workspace](docs/files-workspace.md) · [Web research](docs/web-research.md) · [Browser automation](docs/browser.md) · [Computer use](docs/computer-use.md)
- [Apps](docs/connectors.md) · [Memory and skills](docs/memory-and-skills.md) · [Automations](docs/automations.md) · [Vault](docs/vault.md)
- [Permissions and privacy](docs/permissions-privacy.md) · [Desktop app details](docs/desktop.md) · [Troubleshooting](docs/troubleshooting.md)

**Power users and contributors**

- [Custom MCP servers](docs/mcp.md) · [Qube as an ACP agent](docs/acp.md) · [Environment variables](docs/configuration.md) · [Development and architecture](docs/development.md)
- [Architecture](docs/architecture.md) · [Documentation website](docs/docs-site.md) · [Maintainability audit](docs/maintainability-audit.md)
- [Terms of Service](TERMS.md) · [Privacy Policy](PRIVACY.md)

## Run from source

You don't need this to use Qube — it's for developers and contributors.

```bash
git clone https://github.com/QwErTy-2117/Qube.git
cd Qube
npm install
cp .env.example .env.local   # optional; most settings are configured in-app
npm run dev                  # http://localhost:3010
```

Building the desktop app additionally needs Rust and the
[Tauri prerequisites](https://tauri.app/start/prerequisites):

```bash
node scripts/build-sidecar.js
npm run tauri:build
```

See [Development and architecture](docs/development.md) for the full setup,
test suite, and codebase map.

## Safety and responsibility

Qube acts on your instructions and your approvals, which means you are
responsible for what it does on your behalf — including actions in connected
apps that you didn't foresee step by step. It can make mistakes like any AI,
so review important work and keep backups. Reads and in-workspace work happen
freely; sends, outside-workspace access and computer control are checked
against your request and confirmed with you when in doubt; deletes and other
destructive actions are blocked unless you enable them. Actions inside the
built-in browser and tools from MCP servers you add are not approval-gated, so
be specific. Your data stays local and is sent to your chosen AI provider (and,
for connected apps, through Composio or the provider's own API) to fulfill your
requests. See [Permissions and privacy](docs/permissions-privacy.md), the
[Terms](TERMS.md) and [Privacy Policy](PRIVACY.md).

## License

Apache 2.0 — see [LICENSE](LICENSE).

## Support Qube

Qube is free and open-source. If it saves you time, you can support its
development:

- **BTC:** `bc1qkn3slg3ql0z7xfuzqzwkcx3jv6my7t6xq6ekek`
- **SOL:** `EF8MNkBgeifY3KUtPHzQvQg4o2qw3MCQE1WkVrvFsEjM`
- **ETH:** `0x57C7de26041eab3cafbF7e024E1CC0817E2daf6F`
