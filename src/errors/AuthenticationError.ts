import { MailFloError } from './MailFloError.js';

/**
 * Error thrown when authentication fails
 */
export class AuthenticationError extends MailFloError {
  constructor(message: string, code: string = 'UNAUTHORIZED') {
    super(message, code, { retryable: false });
    this.name = 'AuthenticationError';
  }

  static invalidKey(message?: string): AuthenticationError {
    return new AuthenticationError(
      message ?? 'Invalid API key. Keys must start with mf_live_ or mf_test_',
      'INVALID_API_KEY'
    );
  }

  static missingKey(): AuthenticationError {
    return new AuthenticationError('API key is required', 'MISSING_API_KEY');
  }

  static unauthorized(): AuthenticationError {
    return new AuthenticationError('Unauthorized - check your API key', 'UNAUTHORIZED');
  }

  static forbidden(): AuthenticationError {
    return new AuthenticationError('Access forbidden: insufficient permissions', 'FORBIDDEN');
  }
}
