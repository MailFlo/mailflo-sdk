# Changelog

All notable changes to `@mailflodev/sdk` are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.0] - 2026-07-31

### Added

- **Realtime inbound stream.** `mailflo.inbound.stream({ url, onMessage, ... })`
  opens a WebSocket to MailFlo's realtime push endpoint, for services with no
  public endpoint to receive a webhook (behind NAT, on-prem, outbound-only).
  Pushes a thin `{ id, ... }` notification the moment mail arrives; fetch the
  full message with the existing `inbound.get(id)`. Reconnects automatically
  with exponential backoff (capped, resets on a successful open); a permanent
  failure — invalid/revoked API key (401) or inbound not enabled for the
  project (403) — is never retried. Returns an `InboundStreamConnection` with
  `close()`.
- Types: `InboundStreamEvent`, `InboundStreamOptions`, `InboundStreamConnection`.
- `examples/receive-stream.ts` — a runnable listener that also demonstrates
  the recommended catch-up-on-reconnect pattern via `inbound.list({ since })`.

### Fixed

- **Dropped Node 18 from `engines` and CI (now `>=20.0.0`).** `verifyInboundWebhook`
  uses the global `crypto` (WebCrypto) rather than `node:crypto`, so the same
  code runs unchanged on Vercel Edge, Cloudflare Workers, Deno and Bun. Node 18
  never exposes that global without `--experimental-global-webcrypto` — it was
  only ever added unflagged in Node 19 — so `engines: ">=18.0.0"` was a promise
  this package could not keep, and every Node 18 CI run had been failing on
  `webhooks.test.ts` since inbound webhook verification shipped in 0.3.0. If
  you're on Node 18: upgrade, or run with `--experimental-global-webcrypto`.

### Notes

- Node.js only, for now: authentication is a `Bearer` header on the WebSocket
  handshake, which the WHATWG `WebSocket` used by browsers and Deno cannot
  set. Requires the optional `ws` peer dependency (`npm install ws`); like
  `@react-email/render`, it's loaded dynamically and never bundled, so every
  other export keeps working on every runtime this package supports whether
  or not `ws` is installed.
- Delivery over the stream is explicitly best-effort. `inbound.list({ since })`
  remains the durable path — the same posture as the existing webhook.
- No breaking changes. Existing `emails.*`, `batch.*`, `inbound.list`,
  `inbound.get`, and `verifyInboundWebhook` usage is unaffected — all 64
  pre-existing tests pass unchanged.

## [0.3.0] - 2026-07-12

### Added

- **Inbound email.** `mailflo.inbound.list()` and `mailflo.inbound.get(id)` read
  received mail over the new public API. Paging is keyset — the cursor anchors to
  the last message, so a scan never skips or repeats one when new mail arrives
  behind it. `list()` takes `limit`, and either `since` (start a backfill) or
  `cursor` (continue one); passing both is rejected client-side.
- **Webhook signature verification.** `verifyInboundWebhook({ payload, signature,
  secret })` proves an inbound webhook request came from MailFlo. The HMAC covers
  the timestamp and body, checked against a tolerance window, so a captured
  request cannot be replayed. Constant-time comparison; never throws on a
  malformed header. Uses WebCrypto, so it runs on Node 18+, Vercel Edge,
  Cloudflare Workers, Deno and Bun.
- Types: `InboundEmail`, `InboundAttachment`, `InboundWebhookPayload`,
  `ListInboundOptions`, `ListInboundResult`, `CursorPagination`,
  `VerifyWebhookOptions`.
- `examples/receive-inbound.ts` — a runnable webhook handler and backfill loop.

### Notes

- `InboundEmail` is intentionally the exact shape of the webhook body plus the
  delivery-bookkeeping fields the API adds, so a pushed message and one fetched
  after a missed webhook go through the same handler.
- No breaking changes. Existing `emails.*` and `batch.*` usage is unaffected.

## [0.2.0] - 2026-02-27

### Added

- Resend-compatible client: `emails.send()`, `emails.list()`, `emails.get()`,
  `batch.send()`.
- React Email rendering via the optional `@react-email/render` peer dependency.
- Attachments, scheduled sending, and a `{ data, error }` result type that never
  throws.
- Dual CJS/ESM builds with full TypeScript types.
