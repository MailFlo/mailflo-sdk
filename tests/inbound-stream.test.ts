import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { connectInboundStream, type MinimalWebSocket, type WebSocketCtor } from '../src/inboundStream.js';
import type { InboundStreamEvent } from '../src/types/index.js';

type Listener = (...args: unknown[]) => void;

class FakeWebSocket implements MinimalWebSocket {
  static instances: FakeWebSocket[] = [];

  private readonly listeners = new Map<string, Listener[]>();
  closeCalls = 0;

  constructor(
    public readonly url: string,
    public readonly options?: { headers?: Record<string, string> }
  ) {
    FakeWebSocket.instances.push(this);
  }

  on(event: string, listener: Listener): void {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }

  emit(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }

  close(): void {
    this.closeCalls += 1;
  }
}

function fakeLoader(): () => Promise<WebSocketCtor> {
  return async () => FakeWebSocket as unknown as WebSocketCtor;
}

function latest(): FakeWebSocket {
  const ws = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
  if (!ws) throw new Error('No FakeWebSocket instance was created');
  return ws;
}

const EVENT: InboundStreamEvent = {
  type: 'inbound.email.received',
  id: 'inb_1',
  project_id: 'proj_1',
  to: 'support@yourdomain.com',
  from_email: 'ada@example.com',
  subject: 'Hello',
  received_at: '2026-07-10T00:00:00.000Z',
};

describe('connectInboundStream', () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('throws synchronously when url is missing', () => {
    expect(() =>
      connectInboundStream('mf_test_abc', { url: '', onMessage: vi.fn() }, fakeLoader())
    ).toThrow(/url/);
  });

  it('throws synchronously when onMessage is missing', () => {
    expect(() =>
      connectInboundStream(
        'mf_test_abc',
        { url: 'wss://stream.example.com' } as never,
        fakeLoader()
      )
    ).toThrow(/onMessage/);
  });

  it('connects with an Authorization bearer header carrying the API key', async () => {
    connectInboundStream('mf_test_abc', { url: 'wss://stream.example.com', onMessage: vi.fn() }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    const ws = latest();
    expect(ws.url).toBe('wss://stream.example.com');
    expect(ws.options?.headers).toEqual({ Authorization: 'Bearer mf_test_abc' });
  });

  it('calls onOpen with reconnect: false on the first connection', async () => {
    const onOpen = vi.fn();
    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn(), onOpen }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('open');

    expect(onOpen).toHaveBeenCalledWith({ reconnect: false });
  });

  it('parses a message and calls onMessage', async () => {
    const onMessage = vi.fn();
    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('message', Buffer.from(JSON.stringify(EVENT)));

    expect(onMessage).toHaveBeenCalledWith(EVENT);
  });

  it('decodes a plain string message the same as a Buffer', async () => {
    const onMessage = vi.fn();
    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('message', JSON.stringify(EVENT));

    expect(onMessage).toHaveBeenCalledWith(EVENT);
  });

  it('reports malformed JSON via onError instead of throwing', async () => {
    const onError = vi.fn();
    const onMessage = vi.fn();
    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage, onError }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    expect(() => latest().emit('message', Buffer.from('not json'))).not.toThrow();

    expect(onMessage).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.any(Error));
  });

  it('calls onClose with the code and reason', async () => {
    const onClose = vi.fn();
    connectInboundStream(
      'mf_test_abc',
      { url: 'wss://x', onMessage: vi.fn(), onClose, reconnect: false },
      fakeLoader()
    );
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('close', 1006, Buffer.from('abnormal'));

    expect(onClose).toHaveBeenCalledWith(1006, 'abnormal');
  });

  it('reconnects after a close by default, with backoff, and flags it as a reconnect', async () => {
    vi.useFakeTimers();
    const onOpen = vi.fn();
    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn(), onOpen }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('close', 1006, Buffer.from(''));
    expect(FakeWebSocket.instances).toHaveLength(1); // not yet — backoff pending

    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));

    latest().emit('open');
    expect(onOpen).toHaveBeenLastCalledWith({ reconnect: true });
  });

  it('does not reconnect when reconnect: false', async () => {
    vi.useFakeTimers();
    connectInboundStream(
      'mf_test_abc',
      { url: 'wss://x', onMessage: vi.fn(), reconnect: false },
      fakeLoader()
    );
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('close', 1006, Buffer.from(''));
    await vi.advanceTimersByTimeAsync(60_000);

    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('caps backoff at maxReconnectDelayMs and grows exponentially before the cap', async () => {
    vi.useFakeTimers();
    connectInboundStream(
      'mf_test_abc',
      { url: 'wss://x', onMessage: vi.fn(), maxReconnectDelayMs: 3_000 },
      fakeLoader()
    );
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('close', 1006, Buffer.from('')); // attempt 0 -> delay 1000ms
    await vi.advanceTimersByTimeAsync(999);
    expect(FakeWebSocket.instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));

    latest().emit('close', 1006, Buffer.from('')); // attempt 1 -> delay 2000ms
    await vi.advanceTimersByTimeAsync(1_999);
    expect(FakeWebSocket.instances).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(3));

    latest().emit('close', 1006, Buffer.from('')); // attempt 2 -> would be 4000ms, capped at 3000ms
    await vi.advanceTimersByTimeAsync(2_999);
    expect(FakeWebSocket.instances).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(4));
  });

  it('resets the backoff after a successful open', async () => {
    vi.useFakeTimers();
    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn() }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('close', 1006, Buffer.from(''));
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));

    latest().emit('open'); // resets attempt back to 0
    latest().emit('close', 1006, Buffer.from(''));

    // If the backoff had kept growing this would need 2000ms; it doesn't.
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(3));
  });

  it('does not retry a 401 unexpected-response — the key is wrong, not the network', async () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn(), onError }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('unexpected-response', {}, { statusCode: 401 });
    latest().emit('close', 1000, Buffer.from(''));
    await vi.advanceTimersByTimeAsync(60_000);

    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('401') }));
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('does not retry a 403 unexpected-response — inbound is not enabled for the project', async () => {
    vi.useFakeTimers();
    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn() }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('unexpected-response', {}, { statusCode: 403 });
    latest().emit('close', 1000, Buffer.from(''));
    await vi.advanceTimersByTimeAsync(60_000);

    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('does retry a 500 unexpected-response — a transient server problem', async () => {
    vi.useFakeTimers();
    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn() }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    latest().emit('unexpected-response', {}, { statusCode: 500 });
    latest().emit('close', 1000, Buffer.from(''));
    await vi.advanceTimersByTimeAsync(1_000);

    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
  });

  it('reports socket errors via onError without closing the reconnect loop', async () => {
    const onError = vi.fn();
    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn(), onError }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    const err = new Error('ECONNRESET');
    latest().emit('error', err);

    expect(onError).toHaveBeenCalledWith(err);
  });

  it('close() closes the socket and prevents further reconnects', async () => {
    vi.useFakeTimers();
    const connection = connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn() }, fakeLoader());
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    const ws = latest();
    connection.close();
    expect(ws.closeCalls).toBe(1);

    // A close event arriving after the caller already closed must not reconnect.
    ws.emit('close', 1000, Buffer.from(''));
    await vi.advanceTimersByTimeAsync(60_000);

    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('close() called before the async loader resolves prevents the connection from ever opening', async () => {
    let resolveLoader!: (ctor: WebSocketCtor) => void;
    const loader = () => new Promise<WebSocketCtor>((resolve) => (resolveLoader = resolve));

    const connection = connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn() }, loader);
    connection.close();
    resolveLoader(FakeWebSocket as unknown as WebSocketCtor);

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it('reports a missing "ws" dependency via onError and does not retry', async () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    const failingLoader = () => Promise.reject(new Error('Cannot find module "ws"'));

    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn(), onError }, failingLoader);
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(60_000);

    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  // No injected loader here — this exercises the real dynamic `import("ws")`.
  // "ws" is an optional peer this package never installs for itself (like
  // @react-email/render), so in this test environment the import genuinely
  // fails, and that failure is exactly what onError should describe.
  it('without an injected loader, the real "ws" import fails with an actionable message', async () => {
    const onError = vi.fn();

    connectInboundStream('mf_test_abc', { url: 'wss://x', onMessage: vi.fn(), onError });
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());

    expect(onError.mock.calls[0][0].message).toContain('npm install ws');
  });
});
