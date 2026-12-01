# Contributing to Qube

Thanks for helping improve Qube — a free, open-source, local-first desktop AI
agent.

## What you can send

- **Bug fix PRs**: always welcome. CI runs `tsc --noEmit` and the full test
  suite on the release tag; run the affected tests locally before pushing.
- **Docs and translation PRs**: welcome, no issue needed.
- **New features or changes to how Qube works**: open a feature-request issue
  first. A maintainer adds the `approved` label, then link the issue in the
  PR (`Closes #123`). PRs for unapproved features get closed.
- **Questions and ideas**: use Discussions, not issues.

## Issue forms

Issues are created from the bug-report or feature-request forms only. A
report missing required answers gets labeled and closed by the review
process, so fill in every required field.

## Review process

- Every pull request gets an automated review comment (`## OpenBot Review`)
  from the project's OpenBot reviewer, with findings by priority (P0–P3).
- The commit status `OpenBot review` on the head commit is the gate: it fails
  while unresolved P0/P1 findings remain, or when a review could not run.
- A finding you believe is wrong: comment the concrete reason (the line, the
  guard, the contract) and the reviewer rechecks it and withdraws it if the
  argument holds.

## Verification checklist for your PR

- Narrow checks for what changed: `npx tsc --noEmit`, the affected test
  files.
- Surfaces touched named in the PR body (sidecar, Rust/Tauri shell, Vault,
  browser automation, connectors/MCP, memory, docs).
- Manual smoke test in the packaged app for user-facing changes.
- No credentials, private data, or real vault/card data included.

## Release notes

Releases are cut by the maintainers from `main` when tests pass and the tree
is clean; keep every user-visible change in one commit with a clear message,
including the `Co-authored-by` trailer if you used an assistant.
