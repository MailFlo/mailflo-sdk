import { RestClient } from './RestClient.js';
import { AuthenticationError } from './errors/AuthenticationError.js';
import type {
  MailFloOptions,
  SendEmailParams,
  SendEmailResult,
  Email,
  ListEmailsOptions,
  ListEmailsResult,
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
