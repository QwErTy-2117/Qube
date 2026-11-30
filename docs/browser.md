# Browser automation

For tasks that need a real website — checking opening hours, comparing
products, filling a form, tracking a parcel — Qube drives its own browser and
shows it to you in the **Browser panel** beside the chat. You watch every
page it visits and can take control whenever a human is needed.

## Requirements

Qube does not download a browser. It launches a Chromium-based browser already
on your system, in this order of preference:

1. A path set with the `CHROME_PATH` environment variable (advanced).
2. The standard install locations for your system:
   - **Windows:** Google Chrome, then Microsoft Edge (present on a standard
     Windows install).
   - **macOS:** Google Chrome in `/Applications`.
   - **Linux:** `google-chrome`, `google-chrome-stable`, `chromium`,
     `chromium-browser`, `/opt/google/chrome/chrome` and Snap Chromium.
3. A Playwright-bundled Chromium, if one exists in its cache (also honoring
   `PLAYWRIGHT_BROWSERS_PATH`).

If none is available, browser tasks fail with a clear message. Install Google
Chrome (or Chromium on Linux) and try again.

## What the browser looks like

The browser runs **headless by default** — there is no separate browser
window; the side panel *is* the browser window, streamed live over the Chrome
DevTools Protocol. Qube uses its own browser profile (`.browser-profile` in
the [data directory](./permissions-privacy.md#where-your-data-is-stored)), not
your everyday Chrome profile. Tabs and their cookies persist between tasks, so
Qube can pick up where it left off and stays signed in to sites you have
logged into in the panel.

You can also click, scroll and type directly in the panel; input is forwarded
to the same browser Qube is driving.

The panel mirrors the page at up to about 30 frames per second. Frames are
paced on the server and decoded on a canvas with one decode in flight and only
the newest waiting frame kept, so a busy page stays current instead of
drifting behind — a slow view drops stale frames instead of drawing a backlog.
The screencast uses the same 1280×800 JPEG settings as OpenBot's in-app
browser.

## How Qube works a page

Qube prefers structured page tools over blind clicking:

1. **Navigate** to a URL.
2. **Snapshot** the page to get its text and numbered interactive elements
   (`e1`, `e2`, …), with passwords masked.
3. **Act** on those refs — click, fill, type.
4. If a page is canvas-based, refs are stale, or an element is missing, it
   falls back to **screenshot plus coordinate actions** in the same window.
5. It re-checks the page after navigation or a failed action instead of
   replaying uncertain clicks.

For known destinations it navigates directly (for example a site's search URL)
rather than typing into search boxes.

## When you need to take over

Qube handles public pages on its own, including ordinary payment steps. When a
site shows a CAPTCHA or bot check, Qube detects it, stops retrying, and asks
you to complete it in the Browser panel. When it hits a login or two-factor
prompt that only you can complete, it pauses with a **takeover request**
explaining why. You then:

1. Click into the Browser panel.
2. Complete the login, 2FA, or other protected step yourself.
3. Confirm in Qube, and the task continues.

The takeover lease lasts fifteen minutes, which is enough for awkward logins.
Qube never asks you for passwords in the chat, and it does not store them —
the browser's own profile holds the session, just like a normal browser.

It completes an order or payment when you asked for it; it does not stop at
the final step by default.

> **Important:** actions inside the browser panel (clicking, typing,
> submitting forms, checking out) are **not** routed through Qube's approval
> cards or the Destructive actions switch. Qube follows what you asked for, so
> be specific about purchases and submissions, and watch the panel for
> anything sensitive.

## What the browser cannot do

- It cannot see or control other desktop applications. That is a separate,
  optional capability — see [Computer use](./computer-use.md).
- It does not open untrusted links from emails inside this signed-in browser;
  those are read as plain text instead. See
  [Web research](./web-research.md#links-in-emails-and-messages-are-treated-cautiously).
- It detects bot checks and CAPTCHAs and hands them to you in the Browser
  panel. It does not solve them automatically, because the challenge widget is
  usually hidden from the page snapshot and solving one for you would defeat
  the site's protection.

## Advanced options

These environment variables matter mainly when
[running from source](./development.md); installed desktop users rarely need
them:

| Variable | Effect |
| --- | --- |
| `BROWSER_HEADED=1` (or `BROWSER_HEADLESS=0`) | Show a real operating-system browser window alongside the panel |
| `CHROME_PATH` | Absolute path to the Chrome/Chromium/Edge binary to launch |
| `BROWSER_CDP_PORT` | CDP port (default `9222`) |
| `BROWSER_MCP_DISABLED=1` | Turn off the built-in browser automation service |
| `BROWSER_MCP_COMMAND` / `BROWSER_MCP_ARGS_JSON` | Replace the built-in browser service with a custom command |

If browser tools report “connection closed” or fail to start, see
[Troubleshooting](./troubleshooting.md).
