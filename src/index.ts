export { MailFlo } from './MailFlo.js';
export { verifyInboundWebhook } from './webhooks.js';

// Types
export type {
  MailFloOptions,
  SendEmailParams,
  SendEmailResult,
  Email,
  EmailStatus,
  ListEmailsOptions,
  ListEmailsResult,
  Pagination,
  ErrorResponse,
  Result,
  Attachment,
  BatchSendResult,
  InboundEmail,
  InboundAttachment,
  InboundWebhookPayload,
  ListInboundOptions,
  ListInboundResult,
  CursorPagination,
  VerifyWebhookOptions,
  InboundStreamEvent,
  InboundStreamOptions,
  InboundStreamConnection,
} from './types/index.js';

// Errors
export { MailFloError, AuthenticationError, NetworkError } from './errors/index.js';
