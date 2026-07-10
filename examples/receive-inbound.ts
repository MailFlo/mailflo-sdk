/**
 * Receiving inbound email.
 *
 * Two halves of the same job:
 *   1. The webhook — the primary path. Verify it, then handle the message.
 *   2. The backfill — how you recover the ones your endpoint missed.
 *
 * Run: npx tsx examples/receive-inbound.ts
 */

import { MailFlo, verifyInboundWebhook, type InboundEmail } from '../src/index.js';

const mailflo = new MailFlo(process.env.MAILFLO_API_KEY ?? 'mf_test_example');

async function handle(email: InboundEmail): Promise<void> {
  console.log(`[${email.received_at}] ${email.from_email} → ${email.to}`);
  console.log(`  subject: ${email.subject ?? '(none)'}`);

  for (const attachment of email.attachments) {
    console.log(`  attachment: ${attachment.filename} (${attachment.size} bytes)`);
  }
}

// ---------------------------------------------------------------------------
// 1. Webhook handler (Web standard Request/Response — Next.js, Hono, Workers…)
// ---------------------------------------------------------------------------

export async function POST(request: Request): Promise<Response> {
  // The raw body. Never parse and re-serialize before verifying: the signature
  // covers exact bytes, and key order and escaping are not preserved.
  const payload = await request.text();
  const signature = request.headers.get('X-MailFlo-Signature') ?? '';

  const valid = await verifyInboundWebhook({
    payload,
    signature,
    secret: process.env.MAILFLO_WEBHOOK_SECRET!,
  });

  // Anyone who learns this URL can POST to it.
  if (!valid) {
    return new Response('Invalid signature', { status: 400 });
  }

  await handle(JSON.parse(payload) as InboundEmail);

  // Return 2xx promptly. Non-2xx is retried with backoff, then dead-lettered.
  return new Response('ok');
}

// ---------------------------------------------------------------------------
// 2. Backfill — everything received since the last successful sync
// ---------------------------------------------------------------------------

async function backfill(lastSyncedAt: Date): Promise<Date> {
  let cursor: string | null | undefined;
  let latest = lastSyncedAt;

  do {
    const { data, error } = await mailflo.inbound.list(
      cursor ? { cursor } : { since: lastSyncedAt.toISOString(), limit: 100 }
    );

    if (error) {
      throw new Error(`Backfill failed: ${error.message}`);
    }

    for (const email of data.data) {
      await handle(email);
      latest = new Date(email.received_at);
    }

    // Keyset paging: follow the cursor until it is null. New mail arriving
    // behind us cannot make this scan skip or repeat a message.
    cursor = data.pagination.next_cursor;
  } while (cursor);

  return latest;
}

if (process.env.MAILFLO_API_KEY) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const upTo = await backfill(since);
  console.log(`Backfilled up to ${upTo.toISOString()}`);
} else {
  console.log('Set MAILFLO_API_KEY to run the backfill half of this example.');
}
