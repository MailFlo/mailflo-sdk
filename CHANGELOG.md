# Changelog

All notable changes to `@mailflodev/sdk` are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
