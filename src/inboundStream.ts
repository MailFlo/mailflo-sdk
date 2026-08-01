import type { InboundStreamConnection, InboundStreamEvent, InboundStreamOptions } from './types/index.js';

/**
 * Realtime push for inbound email, for services with no public endpoint to
 * receive a webhook (behind NAT, on-prem, no inbound port — only outbound).
 * MailFlo pushes a thin notification the moment mail arrives; fetch the full
 * body with `inbound.get(id)`.
 *
 * Delivery here is best-effort. `inbound.list({ since })` is the durable path —
 * on every `onOpen`, especially a reconnect, catch up on anything you may have
 * missed while disconnected.
 *
 * Node.js only for now: authentication is a `Bearer` header on the WebSocket
 * handshake, which the WHATWG `WebSocket` used by browsers and Deno cannot set
 * (no custom-header support in the spec). This uses the optional `ws` peer
 * dependency, which can. `npm install ws` to use it.
 */

const DEFAULT_MAX_RECONNECT_DELAY_MS = 30_000;
const INITIAL_RECONNECT_DELAY_MS = 1_000;

type RawData = string | Buffer | ArrayBuffer | Buffer[];

/**
 * The slice of `ws`'s `WebSocket` this module actually uses. Kept minimal and
 * self-contained rather than importing `ws`'s real types — `ws` is an optional
 * peer dependency, and this package must typecheck and build without it
 * installed.
 */
export interface MinimalWebSocket {
  on(event: 'open', listener: () => void): void;
  on(event: 'message', listener: (data: RawData) => void): void;
  on(event: 'close', listener: (code: number, reason: Buffer) => void): void;
  on(event: 'error', listener: (error: Error) => void): void;
  on(
    event: 'unexpected-response',
    listener: (request: unknown, response: { statusCode?: number }) => void
  ): void;
  close(): void;
}

export type WebSocketCtor = new (
  address: string,
  options?: { headers?: Record<string, string> }
) => MinimalWebSocket;

/**
 * Dynamic import so `ws` is never required unless `inbound.stream()` is
 * actually called — the same technique used for the optional
 * `@react-email/render` peer in `MailFlo.ts`, and for the same reason:
 * wrapping it in `Function(...)` hides the specifier from bundlers (tsup)
 * and TypeScript's static import resolution, so a consumer who never installs
 * `ws` never has it pulled into the bundle for every other runtime this
 * package supports (Cloudflare Workers, Deno, browsers).
 */
function rawDataToString(data: RawData): string {
  if (typeof data === 'string') return data;
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return data.toString('utf8');
}

async function defaultLoadWebSocketCtor(): Promise<WebSocketCtor> {
  try {
    const mod = await (Function('return import("ws")')() as Promise<{ default: WebSocketCtor }>);
    return mod.default;
  } catch (cause) {
    throw new Error(
      'inbound.stream() requires the optional "ws" package. Install it with: npm install ws',
      { cause: cause as Error }
    );
  }
}

/**
 * Opens (and, unless `reconnect: false`, keeps open) a WebSocket to MailFlo's
 * realtime inbound stream.
 *
 * The third parameter is an internal seam for tests — real callers never pass
 * it, and `inbound.stream()` never forwards it.
 */
export function connectInboundStream(
  apiKey: string,
  options: InboundStreamOptions,
  loadWebSocketCtor: () => Promise<WebSocketCtor> = defaultLoadWebSocketCtor
): InboundStreamConnection {
  if (!options.url) {
    throw new Error('inbound.stream() requires a url');
  }
  if (typeof options.onMessage !== 'function') {
    throw new Error('inbound.stream() requires onMessage');
  }

  const shouldReconnect = options.reconnect ?? true;
  const maxDelay = options.maxReconnectDelayMs ?? DEFAULT_MAX_RECONNECT_DELAY_MS;

  // Set once by connection.close() or by a permanent (401/403) failure — a bad
  // key or a disabled project cannot be fixed by retrying.
  let stopped = false;
  let attempt = 0;
  let socket: MinimalWebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  function connect(isReconnect: boolean): void {
    if (stopped) return;

    loadWebSocketCtor()
      .then((WebSocketCtor) => {
        if (stopped) return;

        const ws = new WebSocketCtor(options.url, {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        socket = ws;

        ws.on('open', () => {
          attempt = 0;
          options.onOpen?.({ reconnect: isReconnect });
        });

        ws.on('message', (data) => {
          try {
            const event = JSON.parse(rawDataToString(data)) as InboundStreamEvent;
            options.onMessage(event);
          } catch (error) {
            options.onError?.(error as Error);
          }
        });

        ws.on('unexpected-response', (_request, response) => {
          options.onError?.(new Error(`Failed to connect: HTTP ${response.statusCode}`));
          // Not transient: the key is wrong/revoked, or inbound isn't enabled
          // for this project. Retrying changes nothing until the caller acts.
          if (response.statusCode === 401 || response.statusCode === 403) {
            stopped = true;
          }
        });

        ws.on('error', (error) => {
          options.onError?.(error);
        });

        ws.on('close', (code, reason) => {
          socket = null;
          options.onClose?.(code, reason?.toString() ?? '');

          if (!stopped && shouldReconnect) {
            const delay = Math.min(maxDelay, INITIAL_RECONNECT_DELAY_MS * 2 ** attempt);
            attempt += 1;
            reconnectTimer = setTimeout(() => connect(true), delay);
          }
        });
      })
      .catch((error: Error) => {
        // Missing "ws" is a setup problem, not a transient one — don't retry.
        stopped = true;
        options.onError?.(error);
      });
  }

  connect(false);

  return {
    close(): void {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    },
  };
}
