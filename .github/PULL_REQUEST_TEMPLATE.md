## Linked issue

<!-- `Closes #123`. A new feature or a change to how Qube works needs an issue with the `approved` label first. -->

## Type of change

- [ ] Bug fix
- [ ] Small improvement or alignment, with no change to how a feature works
- [ ] New provider, MCP app, or connector
- [ ] Translation or documentation
- [ ] New feature or change to existing behavior (needs an approved issue)

## What changed

<!-- Describe the user-visible outcome and why this is the smallest useful change. -->

## Verification

- [ ] Narrow checks for what changed: a targeted `npx tsc --noEmit` and the affected `npm test` files — CI owns the full suite on the release tag
- [ ] Surfaces touched are named under "What changed": sidecar (Next.js), Rust/Tauri shell, Vault, browser automation, connectors/MCP, memory, docs
- [ ] A feature also works in the packaged desktop app (not only `npm run dev` on port 3010), or "What changed" says why it is dev-only
- [ ] Relevant manual smoke test completed, or not applicable
- [ ] No credentials, private data, real vault or card data, or generated output is included

## Failure modes

<!-- Remove this section unless the PR adds or changes a tests/*.test.ts file. Write the list before the code: one line per way the system can fail, with the test that covers it. -->

- 
