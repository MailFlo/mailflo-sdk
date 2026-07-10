import { describe, it, expect, vi, afterEach } from 'vitest';
import { verifyInboundWebhook } from '../src/webhooks.js';

/**
 * Frozen cross-repo vector. The MailFlo worker signs with WebCrypto in workerd
 * and pins this exact header in its own suite. If this test and that one ever
 * disagree, every customer's signature check breaks.
 */
const SECRET = 'whsec_interop_vector';
const TIMESTAMP = 1752148800;
const BODY = '{"id":"inb_1","subject":"hi"}';
const SIGNATURE =
  't=1752148800,v1=75930482b99c57fb849cbc801bfdc735e4e364a78aaace844f714ff1a5598620';

/** Freeze `now` inside the tolerance window of the fixed timestamp. */
function atSignedTime(offsetSeconds = 0) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date((TIMESTAMP + offsetSeconds) * 1000));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('verifyInboundWebhook', () => {
  it('accepts the exact header the worker produces', async () => {
    atSignedTime();

    await expect(
      verifyInboundWebhook({ payload: BODY, signature: SIGNATURE, secret: SECRET })
    ).resolves.toBe(true);
  });

  it('rejects a tampered body', async () => {
    atSignedTime();

    await expect(
      verifyInboundWebhook({
        payload: '{"id":"inb_1","subject":"evil"}',
        signature: SIGNATURE,
        secret: SECRET,
      })
    ).resolves.toBe(false);
  });

  it('rejects the wrong secret', async () => {
    atSignedTime();

    await expect(
      verifyInboundWebhook({ payload: BODY, signature: SIGNATURE, secret: 'whsec_wrong' })
    ).resolves.toBe(false);
  });

  it('rejects a body that was parsed and re-serialized', async () => {
    atSignedTime();
    // Key order and escaping are not preserved; the MAC covers exact bytes.
    const reserialized = JSON.stringify(JSON.parse(BODY.replace('"id"', '"subject"')));

    await expect(
      verifyInboundWebhook({ payload: reserialized, signature: SIGNATURE, secret: SECRET })
    ).resolves.toBe(false);
  });

  describe('replay protection', () => {
    it('accepts a request inside the tolerance window', async () => {
      atSignedTime(299);

      await expect(
        verifyInboundWebhook({ payload: BODY, signature: SIGNATURE, secret: SECRET })
      ).resolves.toBe(true);
    });

    it('rejects a captured request replayed later', async () => {
      atSignedTime(301);

      await expect(
        verifyInboundWebhook({ payload: BODY, signature: SIGNATURE, secret: SECRET })
      ).resolves.toBe(false);
    });

    // Clock skew cuts both ways; a far-future stamp is as suspect as a stale one.
    it('rejects a timestamp too far in the future', async () => {
      atSignedTime(-301);

      await expect(
        verifyInboundWebhook({ payload: BODY, signature: SIGNATURE, secret: SECRET })
      ).resolves.toBe(false);
    });

    it('honours a custom tolerance', async () => {
      atSignedTime(600);

      await expect(
        verifyInboundWebhook({
          payload: BODY,
          signature: SIGNATURE,
          secret: SECRET,
          toleranceSeconds: 900,
        })
      ).resolves.toBe(true);
    });
  });

  describe('malformed input', () => {
    it('returns false rather than throwing', async () => {
      atSignedTime();

      const bad = ['', 'garbage', 'v1=abc', 't=1752148800', 't=1752148800,v1='];
      for (const signature of bad) {
        await expect(
          verifyInboundWebhook({ payload: BODY, signature, secret: SECRET })
        ).resolves.toBe(false);
      }
    });

    // Number('1e9') and Number(' 1 ') both coerce; a float would slip past ===.
    it('rejects a timestamp that is not a plain integer', async () => {
      atSignedTime();

      for (const t of ['1e9', '1.5', '-1', 'abc', ' 1752148800 ']) {
        await expect(
          verifyInboundWebhook({
            payload: BODY,
            signature: `t=${t},v1=abc`,
            secret: SECRET,
          })
        ).resolves.toBe(false);
      }
    });

    it('rejects empty payload, signature or secret', async () => {
      atSignedTime();

      await expect(
        verifyInboundWebhook({ payload: '', signature: SIGNATURE, secret: SECRET })
      ).resolves.toBe(false);
      await expect(
        verifyInboundWebhook({ payload: BODY, signature: '', secret: SECRET })
      ).resolves.toBe(false);
      await expect(
        verifyInboundWebhook({ payload: BODY, signature: SIGNATURE, secret: '' })
      ).resolves.toBe(false);
    });
  });

  it('accepts one of several v1 values during a secret rotation', async () => {
    atSignedTime();
    const rotating = `t=${TIMESTAMP},v1=${'0'.repeat(64)},v1=${SIGNATURE.split('v1=')[1]}`;

    await expect(
      verifyInboundWebhook({ payload: BODY, signature: rotating, secret: SECRET })
    ).resolves.toBe(true);
  });

  it('rejects when no candidate matches', async () => {
    atSignedTime();
    const wrong = `t=${TIMESTAMP},v1=${'0'.repeat(64)},v1=${'1'.repeat(64)}`;

    await expect(
      verifyInboundWebhook({ payload: BODY, signature: wrong, secret: SECRET })
    ).resolves.toBe(false);
  });
});
