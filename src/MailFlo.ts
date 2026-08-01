import { RestClient } from './RestClient.js';
import { AuthenticationError } from './errors/AuthenticationError.js';
import { connectInboundStream } from './inboundStream.js';
import type {
  MailFloOptions,
  SendEmailParams,
  SendEmailResult,
  Email,
  ListEmailsOptions,
  ListEmailsResult,
  InboundEmail,
  ListInboundOptions,
  ListInboundResult,
  InboundStreamOptions,
  InboundStreamConnection,
  Result,
  BatchSendResult,
} from './types/index.js';

const DEFAULT_BASE_URL = 'https://console.mailflo.dev';
const DEFAULT_TIMEOUT = 30_000;
const DEFAULT_RETRY_ATTEMPTS = 2;

/**
 * MailFlo SDK client for sending and managing transactional emails.
 *
 * @example
 * ```typescript
 * import { MailFlo } from '@mailflodev/sdk';
 *
 * // String constructor (Resend-compatible)
 * const mailflo = new MailFlo('mf_live_...');
 *
 * // Or object constructor
 * const mailflo = new MailFlo({ apiKey: 'mf_live_...' });
 *
 * const { data, error } = await mailflo.emails.send({
 *   from: 'hello@yourdomain.com',
 *   to: 'user@example.com',
 *   subject: 'Hello!',
 *   html: '<p>Welcome!</p>',
 * });
 * ```
 */
export class MailFlo {
  private readonly client: RestClient;

  /** Email operations */
  readonly emails: EmailsApi;

  /** Batch email operations */
  readonly batch: BatchApi;

  /** Received (inbound) email operations */
  readonly inbound: InboundApi;

  constructor(keyOrOptions: string | MailFloOptions) {
    const options: MailFloOptions =
      typeof keyOrOptions === 'string'
        ? { apiKey: keyOrOptions }
        : keyOrOptions;

    if (!options.apiKey) {
      throw AuthenticationError.missingKey();
    }

    if (!options.apiKey.startsWith('mf_live_') && !options.apiKey.startsWith('mf_test_')) {
      throw AuthenticationError.invalidKey();
    }

    this.client = new RestClient({
      apiKey: options.apiKey,
      baseUrl: options.baseUrl ?? DEFAULT_BASE_URL,
      timeout: options.timeout ?? DEFAULT_TIMEOUT,
      retryAttempts: options.retryAttempts ?? DEFAULT_RETRY_ATTEMPTS,
    });

    this.emails = new EmailsApi(this.client);
    this.batch = new BatchApi(this.client);
    this.inbound = new InboundApi(this.client, options.apiKey);
  }
}

class EmailsApi {
  constructor(private readonly client: RestClient) {}

  /**
   * Send an email
   *
   * @example
   * ```typescript
   * const { data, error } = await mailflo.emails.send({
   *   from: 'App <noreply@yourdomain.com>',
   *   to: 'user@example.com',
   *   subject: 'Welcome!',
   *   html: '<h1>Hello</h1>',
   * });
   *
   * if (error) {
   *   console.error(error.message);
   *   return;
   * }
   * console.log('Sent:', data.id);
   * ```
   */
  async send(params: SendEmailParams): Promise<Result<SendEmailResult>> {
    let html = params.html;

    // If react param is provided, render the component to HTML
    if (params.react) {
      try {
        // Dynamic import to avoid type dependency on @react-email/render
        const mod = await (Function('return import("@react-email/render")')() as Promise<{ render: (element: unknown) => Promise<string> }>);
        html = await mod.render(params.react);
      } catch {
        return {
          data: null,
          error: {
            name: 'ReactRenderError',
            message:
              'Failed to render React component. Make sure @react-email/render is installed: npm install @react-email/render',
          },
        };
      }
    }

    const body: Record<string, unknown> = {
      from: params.from,
      to: params.to,
      subject: params.subject,
      html,
      text: params.text,
      reply_to: params.replyTo,
      cc: params.cc,
      bcc: params.bcc,
      headers: params.headers,
      tags: params.tags,
      attachments: params.attachments,
      scheduled_at: params.scheduledAt,
    };

    return this.client.post<SendEmailResult>('/api/v1/emails', body);
  }

  /**
   * List sent emails
   *
   * @example
   * ```typescript
   * const { data, error } = await mailflo.emails.list({ page: 1, pageSize: 25 });
   * ```
   */
  async list(options: ListEmailsOptions = {}): Promise<Result<ListEmailsResult>> {
    return this.client.get<ListEmailsResult>('/api/v1/emails', {
      page: options.page,
      pageSize: options.pageSize,
    });
  }

  /**
   * Get an email by ID
   *
   * @example
   * ```typescript
   * const { data, error } = await mailflo.emails.get('email-id-here');
   * ```
   */
  async get(id: string): Promise<Result<Email>> {
    return this.client.get<Email>(`/api/v1/emails/${id}`);
  }
}

class BatchApi {
  constructor(private readonly client: RestClient) {}

  /**
   * Send up to 100 emails at once
   *
   * @example
   * ```typescript
   * const { data, error } = await mailflo.batch.send([
   *   { from: 'hi@example.com', to: 'a@example.com', subject: 'Hello A', html: '<p>Hi A</p>' },
   *   { from: 'hi@example.com', to: 'b@example.com', subject: 'Hello B', html: '<p>Hi B</p>' },
   * ]);
   * ```
   */
  async send(params: SendEmailParams[]): Promise<Result<BatchSendResult>> {
    if (params.length > 100) {
      return {
        data: null,
        error: {
          name: 'ValidationError',
          message: 'Batch send supports a maximum of 100 emails at once',
        },
      };
    }

    const emails = params.map((p) => ({
      from: p.from,
      to: p.to,
      subject: p.subject,
      html: p.html,
      text: p.text,
      reply_to: p.replyTo,
      cc: p.cc,
      bcc: p.bcc,
      headers: p.headers,
      tags: p.tags,
      attachments: p.attachments,
      scheduled_at: p.scheduledAt,
    }));

    return this.client.post<BatchSendResult>('/api/v1/emails/batch', emails);
  }
}

class InboundApi {
  constructor(
    private readonly client: RestClient,
    private readonly apiKey: string
  ) {}

  /**
   * List received emails, oldest first.
   *
   * Your webhook is the primary way to receive mail. This exists to reconcile
   * after a delivery you missed — an endpoint that was down, a deploy, a bug.
   *
   * Paging is keyset, not offset: the cursor anchors to the last message
   * returned, so a scan never skips or repeats one when new mail arrives behind
   * it. Walk the whole backlog by following `next_cursor` until it is `null`.
   *
   * @example
   * ```typescript
   * // Everything received since your last successful sync
   * let cursor: string | null | undefined;
   * const since = lastSyncedAt.toISOString();
   *
   * do {
   *   const { data, error } = await mailflo.inbound.list(
   *     cursor ? { cursor } : { since }
   *   );
   *   if (error) throw new Error(error.message);
   *
   *   for (const email of data.data) await handle(email);
   *   cursor = data.pagination.next_cursor;
   * } while (cursor);
   * ```
   */
  async list(options: ListInboundOptions = {}): Promise<Result<ListInboundResult>> {
    if (options.since && options.cursor) {
      return {
        data: null,
        error: {
          name: 'ValidationError',
          message: 'Provide either since or cursor, not both',
        },
      };
    }

    return this.client.get<ListInboundResult>('/api/v1/inbound', {
      limit: options.limit,
      since: options.since,
      cursor: options.cursor,
    });
  }

  /**
   * Get a received email by ID.
   *
   * @example
   * ```typescript
   * const { data, error } = await mailflo.inbound.get('inbound-id-here');
   * ```
   */
  async get(id: string): Promise<Result<InboundEmail>> {
    return this.client.get<InboundEmail>(`/api/v1/inbound/${id}`);
  }

  /**
   * Realtime push for services with no public endpoint to receive a webhook.
   * MailFlo pushes a thin `{ id, ... }` notification the moment mail arrives;
   * fetch the full message with `inbound.get(id)`.
   *
   * Node.js only for now — see the `url` option. Requires the optional `ws`
   * peer dependency (`npm install ws`).
   *
   * Delivery is best-effort. Reconnects automatically with backoff by
   * default; call `inbound.list({ since })` in `onOpen` to catch up on
   * anything missed while disconnected.
   *
   * @example
   * ```typescript
   * const connection = mailflo.inbound.stream({
   *   url: streamUrl, // from MailFlo support or your dashboard
   *   onMessage: async (event) => {
   *     const { data, error } = await mailflo.inbound.get(event.id);
   *     if (data) await handle(data);
   *   },
   *   onError: (error) => console.error(error),
   * });
   *
   * // Later:
   * connection.close();
   * ```
   */
  stream(options: InboundStreamOptions): InboundStreamConnection {
    return connectInboundStream(this.apiKey, options);
  }
}
