import { describe, it, expect, vi, afterEach } from 'vitest';
import { MailFlo } from '../src/index.js';

describe('BatchApi', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('send() calls /api/v1/emails/batch', async () => {
    const fn = vi.fn<() => Promise<Response>>().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { data: [{ id: 'e1' }, { id: 'e2' }] } }),
    } as Response);
    globalThis.fetch = fn;

    const mailflo = new MailFlo('mf_test_abc123');
    const result = await mailflo.batch.send([
      { from: 'a@b.com', to: 'c@d.com', subject: 'Hi 1', html: '<p>1</p>' },
      { from: 'a@b.com', to: 'e@f.com', subject: 'Hi 2', html: '<p>2</p>' },
    ]);

    const calledUrl = fn.mock.calls[0][0] as string;
    expect(calledUrl).toContain('/api/v1/emails/batch');
    expect(result.error).toBeNull();
  });

  it('send() maps params to snake_case', async () => {
    const fn = vi.fn<() => Promise<Response>>().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { data: [{ id: 'e1' }] } }),
    } as Response);
    globalThis.fetch = fn;

    const mailflo = new MailFlo('mf_test_abc123');
    await mailflo.batch.send([
      { from: 'a@b.com', to: 'c@d.com', subject: 'Hi', html: '<p>1</p>', replyTo: 'r@b.com', scheduledAt: '2025-01-01T00:00:00Z' },
    ]);

    const body = JSON.parse(fn.mock.calls[0][1]!.body as string);
    expect(body[0].reply_to).toBe('r@b.com');
    expect(body[0].scheduled_at).toBe('2025-01-01T00:00:00Z');
  });

  it('send() returns validation error for >100 emails', async () => {
    const mailflo = new MailFlo('mf_test_abc123');
    const emails = Array.from({ length: 101 }, (_, i) => ({
      from: 'a@b.com',
      to: `user${i}@example.com`,
      subject: `Email ${i}`,
      html: `<p>${i}</p>`,
    }));

    const result = await mailflo.batch.send(emails);

    expect(result.data).toBeNull();
    expect(result.error!.name).toBe('ValidationError');
    expect(result.error!.message).toContain('100');
  });

  it('send() accepts exactly 100 emails', async () => {
    const fn = vi.fn<() => Promise<Response>>().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: { data: Array.from({ length: 100 }, (_, i) => ({ id: `e${i}` })) },
      }),
    } as Response);
    globalThis.fetch = fn;

    const mailflo = new MailFlo('mf_test_abc123');
    const emails = Array.from({ length: 100 }, (_, i) => ({
      from: 'a@b.com',
      to: `user${i}@example.com`,
      subject: `Email ${i}`,
      html: `<p>${i}</p>`,
    }));

    const result = await mailflo.batch.send(emails);
    expect(result.error).toBeNull();
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
