import { MailFloError } from './MailFloError.js';

/**
 * Error thrown for network-related failures
 */
export class NetworkError extends MailFloError {
  readonly statusCode?: number;

  constructor(
    message: string,
    code: string = 'NETWORK_ERROR',
    options: { retryable?: boolean; cause?: Error; statusCode?: number } = {}
  ) {
    super(message, code, { retryable: true, ...options });
    this.name = 'NetworkError';
    this.statusCode = options.statusCode;
  }

  static fromFetch(cause: Error): NetworkError {
    return new NetworkError(
      `Network request failed: ${cause.message}`,
      'NETWORK_ERROR',
      { retryable: true, cause }
    );
  }

  static timeout(timeoutMs: number): NetworkError {
    return new NetworkError(
      `Request timed out after ${timeoutMs}ms`,
      'REQUEST_TIMEOUT',
      { retryable: true }
    );
  }

  static fromStatus(statusCode: number, message?: string): NetworkError {
    const defaultMessages: Record<number, string> = {
      400: 'Bad request',
      404: 'Resource not found',
      422: 'Validation error',
      429: 'Rate limit exceeded',
      500: 'Internal server error',
      502: 'Bad gateway',
      503: 'Service unavailable',
    };

    const retryable = statusCode >= 500 || statusCode === 429;

    let code = 'SERVER_ERROR';
    if (statusCode === 404) code = 'NOT_FOUND';
    else if (statusCode === 400 || statusCode === 422) code = 'VALIDATION_ERROR';
    else if (statusCode === 429) code = 'RATE_LIMITED';

    return new NetworkError(
      message ?? defaultMessages[statusCode] ?? `HTTP error ${statusCode}`,
      code,
      { retryable, statusCode }
    );
  }

  toJSON(): Record<string, unknown> {
    return {
      ...super.toJSON(),
      statusCode: this.statusCode,
    };
  }
}
