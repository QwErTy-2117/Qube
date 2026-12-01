# Vault

The Vault is Qube's local secret store: a tab in **Settings** where you keep
payment cards, logins, API keys and contacts. It works like a mini password
manager inside the app — for example, so Qube can look up which card or API
key belongs to which service, or so you have one place to check your saved
details without leaving your machine.

## Opening it

Open **Settings** (the gear in the app) and choose the **Vault** tab, next to
**Tasks**.

## What you can store

- **Cards** — payment cards shown as credit-card-shaped tiles with the label
  and last four digits. Cards without artwork show a basic tile with the
  detected brand (Visa, Mastercard, Amex, Discover), cardholder name and
  expiry; with custom artwork the tile shows the image with label and last4.
- **Logins** — a website or service with username, password, notes and an
  optional two-step (authenticator) key.
- **API keys** — a named key plus notes.
- **Contacts** — label, name, address (two lines), city, region, postal
  code, country, phone and email. A card can reference a saved contact for
  billing.

Saved cards appear as tiles in the large rounded container; the dashed
**Add card** tile is always the last one. Logins, API keys and contacts are a
compact list below it. Hover a row for **Edit** and **Delete**, or use the
**Add** dropdown on the right to add a login, key or contact.

## Editing and revealing secrets

Editors follow a simple rule: **a secret field you leave empty keeps the
saved value** (an empty card number keeps the saved number, and so on). To
replace a card number, password, key or authenticator key, type the new
value; to change only the label or notes, leave the secret fields empty.
An empty two-step field keeps the saved authenticator key.

Saved secrets are never shown by default. Use the eye (**reveal**) toggle in
the editor to show one value on demand, and hide it again when you're done.

In card and secret editors, **Delete** is on the left. Press it once to arm
it and a second time to confirm. There is no undo.

### Card artwork

To show the original card design, open **Add card** or edit an existing card
and choose a PNG, JPG or WebP under **Card artwork** (up to 10 MB; Qube
resizes it to at most 960px on the long edge, re-encodes it as a small JPEG
without the original file's metadata, and stores it in the encrypted vault).
Use an issuer-provided image or cover the card details before taking a photo
— the tile overlays only the label and last four digits on the image. Qube
doesn't look up designs from card numbers or use Apple Wallet. To return to
the basic tile, choose **Remove artwork**, then **Save**.

## Where it is stored, and how it is protected

- The vault lives in the
  [application data directory](./permissions-privacy.md#where-your-data-is-stored),
  inside the `.memory/` folder as `vault.json`.
- The whole file is **encrypted at rest with AES-256-GCM** using a per-install
  key stored beside it as `vault.key` (mode 0600). This keeps card numbers and
  passwords out of plaintext files, backups and logs — it is not
  hardware-backed security, so still protect your user account and backups.
- The list API never returns secret values — only last4 / has-secret markers —
  and an editor fetches one revealed value at a time.
- Everything stays local. The vault is never synced or sent to any server;
  it is only read locally by Qube.

## If the key is lost

If `vault.key` is deleted or replaced, the saved data cannot be decrypted.
Qube reports the vault as **unreadable** and refuses to overwrite it instead
of silently starting a new one. Keep the key file with your backups if the
encrypted vault matters to you; to start over, remove both `vault.json` and
`vault.key` (quit Qube first — see [Memory and skills](./memory-and-skills.md#deleting-stored-memories)
for why).

## Hard Reset

**Settings → Advanced → Hard Reset** wipes all local state, including the
vault and its key. Back up anything you need before a reset (see
[Permissions and privacy](./permissions-privacy.md#deleting-your-data)).

## Limits

Up to 5,000 items, all kinds combined. Card expiry must be a valid month/year;
API key names are uppercase with digits and underscores (for example
`STRIPE_LIVE_KEY`).
