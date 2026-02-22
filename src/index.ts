export { MailFlo } from './MailFlo.js';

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
} from './types/index.js';

// Errors
export { MailFloError, AuthenticationError, NetworkError } from './errors/index.js';
