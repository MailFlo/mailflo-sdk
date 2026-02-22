import { describe, it, expect, vi, afterEach } from 'vitest';
import { MailFlo } from '../src/index.js';

function mockFetch(data: unknown = { id: 'email_123' }) {
  const fn = vi.fn<() => Promise<Response>>().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ success: true, data }),
  } as Response);
  globalThis.fetch = fn;
  return fn;
}

describe('EmailsApi', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('send() returns Result with data on success', async () => {
    mockFetch({ id: 'email_123' });
    const mailflo = new MailFlo('mf_test_abc123');

    const result = await mailflo.emails.send({
      from: 'test@example.com',
      to: 'user@example.com',
      subject: 'Test',
      html: '<p>Hello</p>',
    });

    expect(result.data).toEqual({ id: 'email_123' });
    expect(result.error).toBeNull();
  });

  it('send() maps camelCase params to snake_case for API', async () => {
    const fn = mockFetch({ id: 'email_123' });
    const mailflo = new MailFlo('mf_test_abc123');

    await mailflo.emails.send({
      from: 'test@example.com',
      to: 'user@example.com',
      subject: 'Test',
      html: '<p>Hi</p>',
      replyTo: 'reply@example.com',
      scheduledAt: '2025-12-25T00:00:00Z',
    });

    const body = JSON.parse(fn.mock.calls[0][1]!.body as string);
    expect(body.reply_to).toBe('reply@example.com');
    expect(body.scheduled_at).toBe('2025-12-25T00:00:00Z');
  });

  it('send() passes attachments through', async () => {
    const fn = mockFetch({ id: 'email_123' });
    const mailflo = new MailFlo('mf_test_abc123');

    await mailflo.emails.send({
      from: 'test@example.com',
      to: 'user@example.com',
      subject: 'Test',
      html: '<p>Hi</p>',
      attachments: [{ filename: 'test.txt', content: 'aGVsbG8=' }],
    });

    const body = JSON.parse(fn.mock.calls[0][1]!.body as string);
    expect(body.attachments).toEqual([{ filename: 'test.txt', content: 'aGVsbG8=' }]);
  });

  it('send() returns error when react render fails', async () => {
    const mailflo = new MailFlo('mf_test_abc123');

    const result = await mailflo.emails.send({
      from: 'test@example.com',
      to: 'user@example.com',
      subject: 'Test',
      react: '<SomeComponent />',
    });

    expect(result.data).toBeNull();
    expect(result.error!.name).toBe('ReactRenderError');
    expect(result.error!.message).toContain('@react-email/render');
  });

  it('get() returns Result with email data', async () => {
    mockFetch({ id: 'email_123', status: 'sent' });
    const mailflo = new MailFlo('mf_test_abc123');

    const result = await mailflo.emails.get('email_123');

    expect(result.data).toEqual({ id: 'email_123', status: 'sent' });
    expect(result.error).toBeNull();
  });

  it('get() calls correct endpoint', async () => {
    const fn = mockFetch({ id: 'email_123' });
    const mailflo = new MailFlo('mf_test_abc123');

    await mailflo.emails.get('email_123');

    const calledUrl = fn.mock.calls[0][0] as string;
    expect(calledUrl).toContain('/api/v1/emails/email_123');
  });

  it('list() returns Result with paginated data', async () => {
    const fn = vi.fn<() => Promise<Response>>().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: [{ id: 'email_1' }],
        pagination: { page: 1, pageSize: 25, total: 1, totalPages: 1 },
      }),
    } as Response);
    globalThis.fetch = fn;

    const mailflo = new MailFlo('mf_test_abc123');
    const result = await mailflo.emails.list({ page: 1, pageSize: 25 });

    expect(result.error).toBeNull();
    expect(result.data).toEqual({
      data: [{ id: 'email_1' }],
      pagination: { page: 1, pageSize: 25, total: 1, totalPages: 1 },
    });
  });
});
