import { RestClient } from './RestClient.js';
import { AuthenticationError } from './errors/AuthenticationError.js';
import type {
  MailFloOptions,
  SendEmailParams,
  SendEmailResult,
  Email,
  ListEmailsOptions,
  ListEmailsResult,
} from './types/index.js';

const DEFAULT_BASE_URL = 'https://console.mailflo.dev';
const DEFAULT_TIMEOUT = 30_000;
const DEFAULT_RETRY_ATTEMPTS = 2;

/**
 * MailFlo SDK client for sending and managing transactional emails
 *
 * @example
 * ```typescript
 * import { MailFlo } from '@mailflodev/sdk';
 *
 * const mailflo = new MailFlo({ apiKey: 'mf_live_...' });
 *
 * const { id } = await mailflo.emails.send({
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

  constructor(options: MailFloOptions) {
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
  }
}

class EmailsApi {
  constructor(private readonly client: RestClient) {}

  /**
   * Send an email
   *
   * @example
   * ```typescript
   * const { id } = await mailflo.emails.send({
   *   from: 'App <noreply@yourdomain.com>',
   *   to: 'user@example.com',
   *   subject: 'Welcome!',
   *   html: '<h1>Hello</h1>',
   *   text: 'Hello',
   * });
   * ```
   */
  async send(params: SendEmailParams): Promise<SendEmailResult> {
    return this.client.post<SendEmailResult>('/api/v1/emails', {
      from: params.from,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
      reply_to: params.replyTo,
      cc: params.cc,
      bcc: params.bcc,
      headers: params.headers,
      tags: params.tags,
    });
  }

  /**
   * List sent emails
   *
   * @example
   * ```typescript
   * const { data, pagination } = await mailflo.emails.list({ page: 1, pageSize: 25 });
   * ```
   */
  async list(options: ListEmailsOptions = {}): Promise<ListEmailsResult> {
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
   * const email = await mailflo.emails.get('email-id-here');
   * ```
   */
  async get(id: string): Promise<Email> {
    return this.client.get<Email>(`/api/v1/emails/${id}`);
  }
}
