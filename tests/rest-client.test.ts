import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RestClient } from '../src/RestClient.js';

function makeClient(overrides: Partial<ConstructorParameters<typeof RestClient>[0]> = {}) {
  return new RestClient({
    apiKey: 'mf_test_abc123',
    baseUrl: 'https://api.example.com',
    timeout: 5000,
    retryAttempts: 0,
    ...overrides,
  });
}

function mockFetch(response: Partial<Response> & { json?: () => Promise<unknown> }) {
  const fn = vi.fn<() => Promise<Response>>().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({}),
    ...response,
  } as Response);
  globalThis.fetch = fn;
  return fn;
}

describe('RestClient', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns { data, error: null } on success', async () => {
    mockFetch({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { id: 'email_123' } }),
    });

    const client = makeClient();
    const result = await client.post<{ id: string }>('/api/v1/emails', { from: 'a@b.com' });

    expect(result).toEqual({ data: { id: 'email_123' }, error: null });
  });

  it('returns auth error for 401', async () => {
    mockFetch({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Unauthorized' }),
    });

    const client = makeClient();
    const result = await client.get('/api/v1/emails');

    expect(result.data).toBeNull();
    expect(result.error).not.toBeNull();
    expect(result.error!.name).toBe('AuthenticationError');
  });

  it('returns auth error for 403', async () => {
    mockFetch({
      ok: false,
      status: 403,
      json: async () => ({ error: 'Forbidden' }),
    });

    const client = makeClient();
    const result = await client.get('/api/v1/emails');

    expect(result.data).toBeNull();
    expect(result.error!.name).toBe('AuthenticationError');
  });

  it('returns network error for 500', async () => {
    mockFetch({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: 'Internal server error' }),
    });

    const client = makeClient();
    const result = await client.get('/api/v1/emails');

    expect(result.data).toBeNull();
    expect(result.error!.name).toBe('NetworkError');
    expect(result.error!.statusCode).toBe(500);
  });

  it('retries on 500 and eventually returns error', async () => {
    const fn = vi.fn<() => Promise<Response>>().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: 'Server error' }),
    } as Response);
    globalThis.fetch = fn;

    const client = makeClient({ retryAttempts: 2 });
    const result = await client.get('/api/v1/emails');

    expect(result.data).toBeNull();
    expect(result.error!.statusCode).toBe(500);
    // initial + 2 retries = 3 total
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('does not retry auth errors', async () => {
    const fn = vi.fn<() => Promise<Response>>().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Unauthorized' }),
    } as Response);
    globalThis.fetch = fn;

    const client = makeClient({ retryAttempts: 2 });
    const result = await client.get('/api/v1/emails');

    expect(result.error!.name).toBe('AuthenticationError');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('appends query parameters to URL', async () => {
    const fn = mockFetch({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: [] }),
    });

    const client = makeClient();
    await client.get('/api/v1/emails', { page: 2, pageSize: 10 });

    const calledUrl = fn.mock.calls[0][0] as string;
    expect(calledUrl).toContain('page=2');
    expect(calledUrl).toContain('pageSize=10');
  });

  it('sends authorization header', async () => {
    const fn = mockFetch({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: {} }),
    });

    const client = makeClient({ apiKey: 'mf_test_secret' });
    await client.get('/api/v1/emails');

    const calledOptions = fn.mock.calls[0][1] as RequestInit;
    expect((calledOptions.headers as Record<string, string>).Authorization).toBe('Bearer mf_test_secret');
  });

  it('handles timeout (abort signal)', async () => {
    const fn = vi.fn<() => Promise<Response>>().mockImplementation(
      () => new Promise((_, reject) => {
        setTimeout(() => reject(new DOMException('The operation was aborted', 'AbortError')), 10);
      })
    );
    globalThis.fetch = fn;

    const client = makeClient({ timeout: 1, retryAttempts: 0 });
    const result = await client.get('/api/v1/emails');

    expect(result.data).toBeNull();
    expect(result.error).not.toBeNull();
  });
});
