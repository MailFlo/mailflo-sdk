import { describe, it, expect, vi, afterEach } from 'vitest';
import { MailFlo } from '../src/index.js';

function mockFetch(body: unknown) {
  const fn = vi.fn<() => Promise<Response>>().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => body,
  } as Response);
  globalThis.fetch = fn;
  return fn;
}

function requestedUrl(fn: ReturnType<typeof mockFetch>): URL {
  return new URL(String(fn.mock.calls[0][0]));
}

const inboundEmail = {
  id: 'inb_1',
  message_id: '<abc@example.com>',
  from: 'Ada <ada@example.com>',
  from_email: 'ada@example.com',
  from_name: 'Ada',
  to: 'support@yourdomain.com',
  cc: [],
  subject: 'Hello',
  text: 'hi',
  html: null,
  headers: {},
  attachments: [],
  received_at: '2026-07-10T00:00:00.000Z',
  webhook_delivered: true,
  webhook_delivered_at: '2026-07-10T00:00:01.000Z',
};

describe('InboundApi', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('list() returns the page and its cursor', async () => {
    mockFetch({
      success: true,
      data: [inboundEmail],
      pagination: { limit: 25, has_more: true, next_cursor: 'abc' },
    });
    const mailflo = new MailFlo('mf_test_abc123');

    const { data, error } = await mailflo.inbound.list();

    expect(error).toBeNull();
    expect(data!.data).toHaveLength(1);
    expect(data!.pagination).toEqual({ limit: 25, has_more: true, next_cursor: 'abc' });
  });

  it('list() sends limit, since and cursor as query params', async () => {
    const fn = mockFetch({ success: true, data: [], pagination: { limit: 5, has_more: false, next_cursor: null } });
    const mailflo = new MailFlo('mf_test_abc123');

    await mailflo.inbound.list({ limit: 5, since: '2026-07-01T00:00:00.000Z' });

    const url = requestedUrl(fn);
    expect(url.pathname).toBe('/api/v1/inbound');
    expect(url.searchParams.get('limit')).toBe('5');
    expect(url.searchParams.get('since')).toBe('2026-07-01T00:00:00.000Z');
    expect(url.searchParams.get('cursor')).toBeNull();
  });

  it('list() omits absent options', async () => {
    const fn = mockFetch({ success: true, data: [], pagination: { limit: 25, has_more: false, next_cursor: null } });
    const mailflo = new MailFlo('mf_test_abc123');

    await mailflo.inbound.list();

    expect(requestedUrl(fn).search).toBe('');
  });

  // They express different starting points; silently preferring one would make
  // a backfill skip messages. Fail before the request leaves the process.
  it('list() rejects since and cursor together without calling the API', async () => {
    const fn = mockFetch({ success: true, data: [], pagination: {} });
    const mailflo = new MailFlo('mf_test_abc123');

    const { data, error } = await mailflo.inbound.list({
      since: '2026-07-01T00:00:00.000Z',
      cursor: 'abc',
    });

    expect(data).toBeNull();
    expect(error!.message).toMatch(/either since or cursor/);
    expect(fn).not.toHaveBeenCalled();
  });

  it('get() fetches a single inbound email', async () => {
    const fn = mockFetch({ success: true, data: inboundEmail });
    const mailflo = new MailFlo('mf_test_abc123');

    const { data, error } = await mailflo.inbound.get('inb_1');

    expect(error).toBeNull();
    expect(data!.id).toBe('inb_1');
    expect(requestedUrl(fn).pathname).toBe('/api/v1/inbound/inb_1');
  });

  it('surfaces API errors as Result.error rather than throwing', async () => {
    globalThis.fetch = vi.fn<() => Promise<Response>>().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ success: false, error: 'Invalid API key', code: 'INVALID_API_KEY' }),
    } as Response);
    const mailflo = new MailFlo('mf_test_abc123');

    const { data, error } = await mailflo.inbound.list();

    expect(data).toBeNull();
    expect(error).not.toBeNull();
  });

  // A whole backfill: follow next_cursor until it is null.
  it('paginates a backlog to exhaustion', async () => {
    const pages = [
      { success: true, data: [{ ...inboundEmail, id: 'a' }], pagination: { limit: 1, has_more: true, next_cursor: 'c1' } },
      { success: true, data: [{ ...inboundEmail, id: 'b' }], pagination: { limit: 1, has_more: true, next_cursor: 'c2' } },
      { success: true, data: [{ ...inboundEmail, id: 'c' }], pagination: { limit: 1, has_more: false, next_cursor: null } },
    ];
    let call = 0;
    globalThis.fetch = vi.fn<() => Promise<Response>>().mockImplementation(
      async () => ({ ok: true, status: 200, json: async () => pages[call++] }) as Response
    );

    const mailflo = new MailFlo('mf_test_abc123');
    const seen: string[] = [];
    let cursor: string | null | undefined;

    do {
      const { data } = await mailflo.inbound.list(cursor ? { cursor } : { limit: 1 });
      seen.push(...data!.data.map((e) => e.id));
      cursor = data!.pagination.next_cursor;
    } while (cursor);

    expect(seen).toEqual(['a', 'b', 'c']);
    expect(call).toBe(3);
  });
});
