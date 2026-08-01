/**
 * Realtime inbound stream — for services with no public endpoint to receive a
 * webhook (behind NAT, on-prem, only outbound internet).
 *
 * MailFlo pushes a thin notification the moment mail arrives; this fetches
 * the full message over the same API key. Node.js only — see the README's
 * "Realtime Inbound Stream" section for why, and `npm install ws`.
 *
 * Run: MAILFLO_API_KEY=... MAILFLO_STREAM_URL=wss://... npx tsx examples/receive-stream.ts
 */

import { MailFlo, type InboundEmail, type InboundStreamEvent } from '../src/index.js';

const mailflo = new MailFlo(process.env.MAILFLO_API_KEY ?? 'mf_test_example');

async function handle(email: InboundEmail): Promise<void> {
  console.log(`[${email.received_at}] ${email.from_email} → ${email.to}`);
  console.log(`  subject: ${email.subject ?? '(none)'}`);
}

let lastReceivedAt: string | undefined;

async function catchUp(): Promise<void> {
  const { data, error } = await mailflo.inbound.list(
    lastReceivedAt ? { since: lastReceivedAt } : { limit: 25 }
  );
  if (error) {
    console.error('Catch-up failed:', error.message);
    return;
  }
  for (const email of data.data) {
    await handle(email);
    lastReceivedAt = email.received_at;
  }
}

async function onStreamMessage(event: InboundStreamEvent): Promise<void> {
  const { data, error } = await mailflo.inbound.get(event.id);
  if (error) {
    console.error('Failed to fetch pushed message:', error.message);
    return;
  }
  await handle(data);
  lastReceivedAt = data.received_at;
}

if (process.env.MAILFLO_API_KEY && process.env.MAILFLO_STREAM_URL) {
  const connection = mailflo.inbound.stream({
    url: process.env.MAILFLO_STREAM_URL,
    onMessage: (event) => void onStreamMessage(event),
    onOpen: ({ reconnect }) => {
      console.log(reconnect ? 'Reconnected — catching up' : 'Connected');
      // The stream is best-effort; inbound.list is the durable path. Always
      // catch up here, especially after a reconnect.
      void catchUp();
    },
    onError: (error) => console.error('Stream error:', error.message),
    onClose: (code, reason) => console.log(`Closed (${code}) ${reason}`),
  });

  process.on('SIGINT', () => {
    connection.close();
    process.exit(0);
  });
} else {
  console.log('Set MAILFLO_API_KEY and MAILFLO_STREAM_URL to run this example.');
}
