import type { VerifyWebhookOptions } from './types/index.js';

/**
 * Inbound webhook signature verification.
 *
 * MailFlo POSTs received mail to a URL you control. Anyone who learns that URL
 * can POST to it, so verify every request before trusting its contents.
 *
 *   X-MailFlo-Signature: t=1752148800,v1=<hex hmac-sha256>
 *
 * The MAC covers `${t}.${rawBody}`. The timestamp is inside the MAC so a
 * captured body cannot be replayed by moving `t` forward, and it is checked
 * against a tolerance window so a captured request cannot be replayed later.
 *
 * Uses WebCrypto rather than `node:crypto`, so it runs unchanged on Node 20+,
 * Vercel Edge, Cloudflare Workers, Deno and Bun. (Not Node 18: its global
 * `crypto` is only available behind `--experimental-global-webcrypto`, and
 * the unflagged global didn't land until Node 19.)
 */

const DEFAULT_TOLERANCE_SECONDS = 300;

interface ParsedSignature {
  timestamp: number;
  signatures: string[];
}

function parseSignatureHeader(header: string): ParsedSignature | null {
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of header.split(',')) {
    const separatorAt = part.indexOf('=');
    if (separatorAt === -1) continue;

    const key = part.slice(0, separatorAt).trim();
    const value = part.slice(separatorAt + 1).trim();

    if (key === 't') {
      // Must be a plain integer: Number('1e9') and Number(' 1 ') both coerce.
      if (!/^\d+$/.test(value)) return null;
      timestamp = Number(value);
    } else if (key === 'v1' && value) {
      signatures.push(value);
    }
  }

  if (timestamp === null || signatures.length === 0) return null;
  return { timestamp, signatures };
}

/**
 * Constant-time comparison. A plain `===` returns as soon as bytes differ,
 * leaking the correct prefix to an attacker who can time your responses.
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;

  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return toHex(mac);
}

/**
 * Verify that an inbound webhook request really came from MailFlo.
 *
 * Pass the **raw** request body. A body that has been parsed and re-serialized
 * will not match, because key order and escaping are not preserved.
 *
 * @example
 * ```typescript
 * import { verifyInboundWebhook } from '@mailflodev/sdk';
 *
 * export async function POST(request: Request) {
 *   const payload = await request.text();
 *   const signature = request.headers.get('X-MailFlo-Signature') ?? '';
 *
 *   const valid = await verifyInboundWebhook({
 *     payload,
 *     signature,
 *     secret: process.env.MAILFLO_WEBHOOK_SECRET!,
 *   });
 *
 *   if (!valid) return new Response('Invalid signature', { status: 400 });
 *
 *   const email = JSON.parse(payload);
 *   // ... handle it
 *   return new Response('ok');
 * }
 * ```
 *
 * @returns `true` when the signature is valid and within the tolerance window.
 *   Never throws on a malformed header — it simply returns `false`.
 */
export async function verifyInboundWebhook(
  options: VerifyWebhookOptions
): Promise<boolean> {
  const { payload, signature, secret } = options;
  const tolerance = options.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;

  if (!payload || !signature || !secret) return false;

  const parsed = parseSignatureHeader(signature);
  if (!parsed) return false;

  // Bounds replay of a captured request. Absolute difference, because a
  // timestamp far in the future is as suspect as a stale one.
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - parsed.timestamp) > tolerance) return false;

  const expected = await hmacHex(secret, `${parsed.timestamp}.${payload}`);

  // Compare every candidate so the work does not depend on which one matches;
  // multiple v1 values can appear while a secret is being rotated.
  let matched = false;
  for (const candidate of parsed.signatures) {
    if (timingSafeEqual(expected, candidate)) matched = true;
  }
  return matched;
}
