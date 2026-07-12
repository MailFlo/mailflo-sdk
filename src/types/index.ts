/** Options for creating a MailFlo client */
export interface MailFloOptions {
  /** API key (mf_live_... or mf_test_...) */
  apiKey: string;

  /** Base URL for the API. Defaults to https://console.mailflo.dev */
  baseUrl?: string;

  /** Request timeout in milliseconds. Defaults to 30000 */
  timeout?: number;

  /** Number of retry attempts for failed requests. Defaults to 2 */
  retryAttempts?: number;
}

/** Error response returned in Result when an operation fails */
export interface ErrorResponse {
  name: string;
  message: string;
  statusCode?: number;
}

/** Discriminated union for API responses — never throws */
export type Result<T> =
  | { data: T; error: null }
  | { data: null; error: ErrorResponse };

/** File attachment */
export interface Attachment {
  /** Filename shown to recipient */
  filename: string;
  /** File content as base64 string or Buffer */
  content?: string | Buffer;
  /** URL path to file */
  path?: string;
  /** MIME type */
  content_type?: string;
}

/** Result of a batch send operation */
export interface BatchSendResult {
  data: Array<{ id: string }>;
}

/** Email sending parameters */
export interface SendEmailParams {
  /** Sender email or "Name <email>" format */
  from: string;

  /** Recipient email(s) */
  to: string | string[];

  /** Email subject */
  subject: string;

  /** HTML body */
  html?: string;

  /** Plain text body */
  text?: string;

  /** Reply-to address(es) */
  replyTo?: string | string[];

  /** CC address(es) */
  cc?: string | string[];

  /** BCC address(es) */
  bcc?: string | string[];

  /** Custom email headers */
  headers?: Record<string, string>;

  /** Tags for tracking */
  tags?: Array<{ name: string; value: string }>;

  /** File attachments */
  attachments?: Attachment[];

  /** Schedule delivery at a future time (ISO 8601 datetime string) */
  scheduledAt?: string;

  /** React Email component — requires @react-email/render as peer dependency */
  react?: unknown;
}

/** Result of sending an email */
export interface SendEmailResult {
  /** The email ID */
  id: string;
}

/** Email status */
export type EmailStatus = 'pending' | 'sent' | 'delivered' | 'bounced' | 'complained' | 'failed';

/** Email record returned by the API */
export interface Email {
  id: string;
  projectId: string;
  apiKeyId: string | null;
  fromEmail: string;
  fromName: string | null;
  toEmail: string;
  replyTo: string | null;
  subject: string;
  htmlBody: string | null;
  textBody: string | null;
  headers: Record<string, string> | null;
  tags: Array<{ name: string; value: string }> | null;
  sesMessageId: string | null;
  sesRegion: string | null;
  status: EmailStatus;
  statusHistory: Array<{ status: string; timestamp: string }>;
  errorCode: string | null;
  errorMessage: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  bouncedAt: string | null;
  complainedAt: string | null;
  createdAt: string;
}

/** Pagination metadata */
export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Options for listing emails */
export interface ListEmailsOptions {
  /** Page number (default: 1) */
  page?: number;

  /** Page size (default: 25, max: 100) */
  pageSize?: number;
}

/** Paginated list result */
export interface ListEmailsResult {
  data: Email[];
  pagination: Pagination;
}

/** API error response shape */
export interface ApiErrorResponse {
  success: false;
  error: string;
  code?: string;
}

// ============================================================================
// Inbound email
// ============================================================================

/** An attachment on a received email. Metadata only; bytes are not delivered. */
export interface InboundAttachment {
  filename: string;
  mimeType: string;
  size: number;
}

/**
 * A received email.
 *
 * This is exactly the body MailFlo POSTs to your inbound webhook, plus the
 * delivery-bookkeeping fields (`spamScore`, `webhookDelivered`,
 * `webhookDeliveredAt`) that only the API can know. That parity is deliberate:
 * a webhook body and a record fetched after a missed delivery can go through
 * the same handler.
 */
export interface InboundEmail {
  /** MailFlo's id for this message. */
  id: string;

  /** The RFC 5322 Message-ID from the sender, if present. */
  message_id: string | null;

  /** Formatted sender, e.g. `Ada <ada@example.com>`. */
  from: string;
  from_email: string;
  from_name: string | null;

  /** The recipient this message was delivered to. */
  to: string;
  cc: string[];

  subject: string | null;
  text: string | null;
  html: string | null;

  headers: Record<string, string>;
  attachments: InboundAttachment[];

  /** ISO 8601. */
  received_at: string;

  /** Present on API responses, absent from webhook bodies. */
  spam_score?: number | null;
  webhook_delivered?: boolean;
  webhook_delivered_at?: string | null;
}

/** The webhook body: an InboundEmail without the delivery bookkeeping. */
export type InboundWebhookPayload = Omit<
  InboundEmail,
  'spam_score' | 'webhook_delivered' | 'webhook_delivered_at'
>;

/** Options for listing inbound emails. */
export interface ListInboundOptions {
  /** How many to return (default: 25, max: 100). */
  limit?: number;

  /**
   * Start a backfill: return messages received strictly after this instant.
   * ISO 8601. Mutually exclusive with `cursor`.
   */
  since?: string;

  /**
   * Continue a backfill from a previous `next_cursor`. Mutually exclusive with
   * `since`.
   */
  cursor?: string;
}

/**
 * Keyset pagination.
 *
 * The cursor anchors to the last row returned rather than an offset, so a scan
 * never skips or repeats a message when new mail arrives behind it.
 */
export interface CursorPagination {
  limit: number;
  has_more: boolean;
  /** Pass to the next `list()` call. `null` once the scan is exhausted. */
  next_cursor: string | null;
}

export interface ListInboundResult {
  data: InboundEmail[];
  pagination: CursorPagination;
}

/** Arguments to {@link verifyInboundWebhook}. */
export interface VerifyWebhookOptions {
  /** The exact request body, as a string. Do not re-serialize a parsed object. */
  payload: string;

  /** The `X-MailFlo-Signature` header value. */
  signature: string;

  /** The project's signing secret (`whsec_...`), from Project Settings. */
  secret: string;

  /** Max clock skew in seconds (default: 300). */
  toleranceSeconds?: number;
}
