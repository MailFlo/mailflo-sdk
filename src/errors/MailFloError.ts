/**
 * Base error class for all MailFlo SDK errors
 */
export class MailFloError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(
    message: string,
    code: string,
    options: { retryable?: boolean; cause?: Error } = {}
  ) {
    super(message);
    this.name = 'MailFloError';
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.cause = options.cause;

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      retryable: this.retryable,
    };
  }

  toString(): string {
    return `${this.name} [${this.code}]: ${this.message}`;
  }
}
