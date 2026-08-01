# @mailflodev/sdk

[![npm version](https://img.shields.io/npm/v/@mailflodev/sdk.svg)](https://www.npmjs.com/package/@mailflodev/sdk)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6+-blue.svg)](https://www.typescriptlang.org/)

Official TypeScript SDK for [MailFlo](https://mailflo.dev) — transactional email sending and receiving.

- Send, receive, and verify inbound webhooks
- Realtime inbound stream (WebSocket) for services with no public endpoint
- Zero runtime dependencies
- Dual CJS/ESM builds
- Full TypeScript support
- Never throws — all methods return `{ data, error }`
- Automatic retries with exponential backoff

## Installation

```bash
npm install @mailflodev/sdk
```

## Quick Start

```typescript
import { MailFlo } from '@mailflodev/sdk';

const mailflo = new MailFlo('mf_live_...');

const { data, error } = await mailflo.emails.send({
  from: 'hello@yourdomain.com',
  to: 'user@example.com',
  subject: 'Welcome!',
  html: '<h1>Hello!</h1>',
});

if (error) {
  console.error(error.message);
} else {
  console.log('Sent:', data.id);
}
```

## Constructor

```typescript
// String (API key only)
const mailflo = new MailFlo('mf_live_...');

// Options object
const mailflo = new MailFlo({
  apiKey: 'mf_live_...',
  baseUrl: 'https://console.mailflo.dev', // default
  timeout: 30000,                          // default, ms
  retryAttempts: 2,                        // default
});
```

## API Reference

### `emails.send(params)`

Send a single email. Returns `Result<SendEmailResult>`.

```typescript
const { data, error } = await mailflo.emails.send({
  from: 'App <noreply@yourdomain.com>',
  to: 'user@example.com',          // string or string[]
  subject: 'Hello!',
  html: '<h1>Hello</h1>',
  text: 'Hello',                    // optional plain text
  replyTo: 'support@yourdomain.com', // optional
  cc: 'cc@example.com',             // optional, string or string[]
  bcc: 'bcc@example.com',           // optional, string or string[]
  headers: { 'X-Custom': 'value' }, // optional
  tags: [{ name: 'campaign', value: 'welcome' }], // optional
  attachments: [{ filename: 'invoice.pdf', content: base64String }], // optional
  scheduledAt: '2025-12-25T00:00:00Z', // optional, ISO 8601
});
```

### `emails.get(id)`

Get an email by ID. Returns `Result<Email>`.

```typescript
const { data, error } = await mailflo.emails.get('email-id');
```

### `emails.list(options?)`

List sent emails with pagination. Returns `Result<ListEmailsResult>`.

```typescript
const { data, error } = await mailflo.emails.list({ page: 1, pageSize: 25 });

if (data) {
  console.log(data.data);       // Email[]
  console.log(data.pagination); // { page, pageSize, total, totalPages }
}
```

### `batch.send(params[])`

Send up to 100 emails at once. Returns `Result<BatchSendResult>`.

```typescript
const { data, error } = await mailflo.batch.send([
  { from: 'hi@example.com', to: 'a@example.com', subject: 'Hi A', html: '<p>Hi</p>' },
  { from: 'hi@example.com', to: 'b@example.com', subject: 'Hi B', html: '<p>Hi</p>' },
]);

if (data) {
  for (const email of data.data) {
    console.log('Sent:', email.id);
  }
}
```

### `inbound.list(options?)`

List received emails, oldest first. Returns `Result<ListInboundResult>`.

Your webhook is the primary way to receive mail. This exists to reconcile after
a delivery you missed — an endpoint that was down, a deploy, a bug.

Paging is **keyset**, not offset: the cursor anchors to the last message
returned, so a scan never skips or repeats one when new mail arrives behind it.

```typescript
const { data, error } = await mailflo.inbound.list({ limit: 25 });

if (data) {
  console.log(data.data);       // InboundEmail[]
  console.log(data.pagination); // { limit, has_more, next_cursor }
}
```

| Option | Type | Description |
|---|---|---|
| `limit` | `number` | How many to return. Default `25`, max `100`. |
| `since` | `string` | ISO 8601. Start a backfill: messages received strictly after this instant. |
| `cursor` | `string` | Continue a backfill from a previous `next_cursor`. |

`since` and `cursor` are mutually exclusive — they express different starting
points, and silently preferring one would make a backfill skip messages.

**Walking the whole backlog:**

```typescript
let cursor: string | null | undefined;
const since = lastSyncedAt.toISOString();

do {
  const { data, error } = await mailflo.inbound.list(cursor ? { cursor } : { since });
  if (error) throw new Error(error.message);

  for (const email of data.data) {
    await handle(email);
  }
  cursor = data.pagination.next_cursor;
} while (cursor);
```

### `inbound.get(id)`

Get a received email by ID. Returns `Result<InboundEmail>`.

```typescript
const { data, error } = await mailflo.inbound.get('inbound-id-here');
```

### `inbound.stream(options)`

Realtime push for services with no public endpoint to receive a webhook.
Returns an `InboundStreamConnection` immediately; see [Realtime Inbound
Stream](#realtime-inbound-stream) below for the full picture.

```typescript
const connection = mailflo.inbound.stream({
  url: streamUrl, // from MailFlo support or your dashboard
  onMessage: async (event) => {
    const { data } = await mailflo.inbound.get(event.id);
    if (data) await handle(data);
  },
});

// Later:
connection.close();
```

| Option | Type | Description |
|---|---|---|
| `url` | `string` | The `wss://` URL for your project's stream. Not derived from `baseUrl` — different infrastructure than the REST API. |
| `onMessage` | `(event: InboundStreamEvent) => void` | Called for every pushed event. Required. |
| `onOpen` | `(info: { reconnect: boolean }) => void` | Called once open. `reconnect: true` means this wasn't the first connection. |
| `onError` | `(error: Error) => void` | Called on any connection problem. Not fatal by itself. |
| `onClose` | `(code: number, reason: string) => void` | Called whenever the socket closes, before any reconnect. |
| `reconnect` | `boolean` | Reconnect with backoff when the connection drops. Default `true`. |
| `maxReconnectDelayMs` | `number` | Cap on backoff between reconnect attempts. Default `30000`. |

## Receiving Email

Point your domain's MX record at MailFlo (see the DNS page in your project), set
an **Inbound Webhook URL** in project settings, and MailFlo will POST each
received message to it.

The webhook body is exactly what `inbound.get()` returns, minus the delivery
bookkeeping — so a pushed message and one you backfilled can go through the same
handler.

```json
{
  "id": "inb_...",
  "message_id": "<abc@example.com>",
  "from": "Ada <ada@example.com>",
  "from_email": "ada@example.com",
  "from_name": "Ada",
  "to": "support@yourdomain.com",
  "cc": [],
  "subject": "Hello",
  "text": "hi there",
  "html": "<p>hi there</p>",
  "headers": { "message-id": "<abc@example.com>" },
  "attachments": [{ "filename": "receipt.pdf", "mimeType": "application/pdf", "size": 8421 }],
  "received_at": "2026-07-10T09:14:22.000Z"
}
```

Delivery is retried with backoff and eventually dead-lettered. Anything you miss
is still available from `inbound.list({ since })`.

### Verifying webhook signatures

**Anyone who learns your webhook URL can POST to it.** Verify every request
before trusting its contents.

Each delivery carries an `X-MailFlo-Signature` header:

```
X-MailFlo-Signature: t=1752148800,v1=<hex hmac-sha256>
```

The HMAC covers `${t}.${rawBody}`. Copy the **Signing Secret** from your project
settings and verify with `verifyInboundWebhook`:

```typescript
import { verifyInboundWebhook } from '@mailflodev/sdk';

export async function POST(request: Request) {
  // The raw body. Do NOT parse and re-serialize it — the signature covers
  // exact bytes, and key order and escaping are not preserved.
  const payload = await request.text();
  const signature = request.headers.get('X-MailFlo-Signature') ?? '';

  const valid = await verifyInboundWebhook({
    payload,
    signature,
    secret: process.env.MAILFLO_WEBHOOK_SECRET!,
  });

  if (!valid) {
    return new Response('Invalid signature', { status: 400 });
  }

  const email = JSON.parse(payload);
  console.log('Received mail from', email.from_email);

  return new Response('ok');
}
```

`verifyInboundWebhook` never throws — a malformed header just returns `false`.
It uses WebCrypto, so it runs unchanged on Node 20+, Vercel Edge, Cloudflare
Workers, Deno and Bun.

| Option | Type | Description |
|---|---|---|
| `payload` | `string` | The raw request body. |
| `signature` | `string` | The `X-MailFlo-Signature` header value. |
| `secret` | `string` | The project's signing secret (`whsec_...`). |
| `toleranceSeconds` | `number` | Max clock skew. Default `300`. |

The timestamp is signed alongside the body and checked against the tolerance
window, so a captured request cannot be replayed later.

Express, rather than Web standard `Request`:

```typescript
import express from 'express';
import { verifyInboundWebhook } from '@mailflodev/sdk';

const app = express();

// `express.raw` preserves the exact bytes; `express.json` would not.
app.post('/inbound', express.raw({ type: 'application/json' }), async (req, res) => {
  const valid = await verifyInboundWebhook({
    payload: req.body.toString('utf8'),
    signature: req.header('X-MailFlo-Signature') ?? '',
    secret: process.env.MAILFLO_WEBHOOK_SECRET!,
  });

  if (!valid) return res.status(400).send('Invalid signature');

  const email = JSON.parse(req.body.toString('utf8'));
  res.send('ok');
});
```

## Realtime Inbound Stream

A webhook needs a public endpoint. Some services don't have one — behind NAT,
on-prem, no inbound port open — even though they're online and can make
outbound connections all day. `inbound.stream()` is for those: MailFlo pushes
a thin `{ id, ... }` notification over a WebSocket the moment mail arrives,
and you fetch the full message with `inbound.get(id)` over the same API key
you already trust.

```typescript
const connection = mailflo.inbound.stream({
  url: streamUrl, // from MailFlo support or your dashboard
  onMessage: async (event) => {
    const { data, error } = await mailflo.inbound.get(event.id);
    if (data) await handle(data);
  },
  onOpen: ({ reconnect }) => {
    if (reconnect) {
      // The stream is best-effort — catch up on anything missed while
      // disconnected. inbound.list is durable; the stream is not.
    }
  },
  onError: (error) => console.error(error),
});

// Later:
connection.close();
```

**This is Node.js only, for now.** Authentication is a `Bearer` header on the
WebSocket handshake — the WHATWG `WebSocket` used by browsers and Deno has no
way to set custom headers on the handshake, by spec. This uses the optional
`ws` peer dependency, which can:

```bash
npm install ws
```

If `ws` isn't installed, `onError` receives a clear message telling you to
install it — `inbound.stream()` never throws for this, since the failure
happens asynchronously after the call returns.

**Delivery is best-effort.** A dropped connection can lose a notification in
flight. `inbound.list({ since })` is the durable path — exactly the same
backfill pattern as [recovering a missed webhook](#receiving-email). Call it
in `onOpen` whenever `reconnect` is `true`.

**Reconnection** is automatic by default, with exponential backoff capped at
`maxReconnectDelayMs` (default 30s), and resets once a connection opens
successfully. A permanent failure — an invalid or revoked API key (401), or a
project that doesn't have inbound enabled (403) — is never retried, regardless
of the `reconnect` option: retrying changes nothing until you fix the actual
problem. `onError` fires in every case so you can tell the two apart.

```typescript
export interface InboundStreamEvent {
  type: 'inbound.email.received';
  id: string;         // pass to inbound.get(id)
  project_id: string;
  to: string;
  from_email: string;
  subject: string | null;
  received_at: string; // ISO 8601
}
```

## React Email

Render React Email components directly. Requires `@react-email/render` as a peer dependency:

```bash
npm install @react-email/render
```

```tsx
import { WelcomeEmail } from './emails/welcome';

const { data, error } = await mailflo.emails.send({
  from: 'hello@yourdomain.com',
  to: 'user@example.com',
  subject: 'Welcome!',
  react: WelcomeEmail({ name: 'User' }),
});
```

## Attachments

```typescript
import { readFileSync } from 'fs';

const { data, error } = await mailflo.emails.send({
  from: 'hello@yourdomain.com',
  to: 'user@example.com',
  subject: 'Your invoice',
  html: '<p>Please find your invoice attached.</p>',
  attachments: [
    {
      filename: 'invoice.pdf',
      content: readFileSync('./invoice.pdf').toString('base64'),
      content_type: 'application/pdf',
    },
  ],
});
```

## Scheduled Sending

```typescript
const { data, error } = await mailflo.emails.send({
  from: 'hello@yourdomain.com',
  to: 'user@example.com',
  subject: 'Scheduled email',
  html: '<p>This email was scheduled!</p>',
  scheduledAt: '2025-12-25T09:00:00Z',
});
```

## Error Handling

All methods return `{ data, error }` and never throw. Check `error` before using `data`:

```typescript
const { data, error } = await mailflo.emails.send({ /* ... */ });

if (error) {
  console.error(error.name);       // e.g. "AuthenticationError", "NetworkError"
  console.error(error.message);    // human-readable message
  console.error(error.statusCode); // HTTP status code (when available)
  return;
}

// data is guaranteed non-null here
console.log(data.id);
```

The constructor is the only method that throws — if the API key is missing or invalid:

```typescript
try {
  const mailflo = new MailFlo('bad_key');
} catch (err) {
  // AuthenticationError: Invalid API key
}
```

## Migrating from Resend

MailFlo's API is designed to be compatible with [Resend](https://resend.com). Here are the key differences:

| Resend | MailFlo |
|--------|---------|
| `new Resend('re_...')` | `new MailFlo('mf_live_...')` |
| `resend.emails.send(...)` | `mailflo.emails.send(...)` |
| `resend.batch.send(...)` | `mailflo.batch.send(...)` |
| `{ data, error }` response | `{ data, error }` response |

Minimal migration:

```diff
- import { Resend } from 'resend';
+ import { MailFlo } from '@mailflodev/sdk';

- const resend = new Resend('re_...');
+ const mailflo = new MailFlo('mf_live_...');

- const { data, error } = await resend.emails.send({ ... });
+ const { data, error } = await mailflo.emails.send({ ... });
```

## License

[MIT](./LICENSE)
