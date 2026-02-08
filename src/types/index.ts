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
