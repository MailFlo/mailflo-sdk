import { describe, it, expect } from 'vitest';
import { MailFloError, AuthenticationError, NetworkError } from '../src/index.js';

describe('MailFloError', () => {
  it('sets name, code, message', () => {
    const err = new MailFloError('test error', 'TEST_CODE');
    expect(err.name).toBe('MailFloError');
    expect(err.code).toBe('TEST_CODE');
    expect(err.message).toBe('test error');
    expect(err.retryable).toBe(false);
  });

  it('serializes to JSON', () => {
    const err = new MailFloError('test', 'CODE');
    const json = err.toJSON();
    expect(json).toEqual({
      name: 'MailFloError',
      message: 'test',
      code: 'CODE',
      retryable: false,
    });
  });

  it('serializes to string', () => {
    const err = new MailFloError('test', 'CODE');
    expect(err.toString()).toBe('MailFloError [CODE]: test');
  });
});

describe('AuthenticationError', () => {
  it('extends MailFloError', () => {
    const err = new AuthenticationError('test');
    expect(err).toBeInstanceOf(MailFloError);
    expect(err).toBeInstanceOf(AuthenticationError);
  });

  it('is never retryable', () => {
    const err = new AuthenticationError('test');
    expect(err.retryable).toBe(false);
  });

  it('invalidKey() factory', () => {
    const err = AuthenticationError.invalidKey();
    expect(err.code).toBe('INVALID_API_KEY');
    expect(err.message).toContain('Invalid API key');
  });

  it('invalidKey() accepts custom message', () => {
    const err = AuthenticationError.invalidKey('Custom message');
    expect(err.message).toBe('Custom message');
  });

  it('missingKey() factory', () => {
    const err = AuthenticationError.missingKey();
    expect(err.code).toBe('MISSING_API_KEY');
  });

  it('unauthorized() factory', () => {
    const err = AuthenticationError.unauthorized();
    expect(err.code).toBe('UNAUTHORIZED');
  });

  it('forbidden() factory', () => {
    const err = AuthenticationError.forbidden();
    expect(err.code).toBe('FORBIDDEN');
  });
});

describe('NetworkError', () => {
  it('extends MailFloError', () => {
    const err = new NetworkError('test');
    expect(err).toBeInstanceOf(MailFloError);
    expect(err).toBeInstanceOf(NetworkError);
  });

  it('is retryable by default', () => {
    const err = new NetworkError('test');
    expect(err.retryable).toBe(true);
  });

  it('fromStatus() sets statusCode', () => {
    const err = NetworkError.fromStatus(500);
    expect(err.statusCode).toBe(500);
    expect(err.retryable).toBe(true);
  });

  it('fromStatus() 400 is not retryable', () => {
    const err = NetworkError.fromStatus(400);
    expect(err.statusCode).toBe(400);
    expect(err.retryable).toBe(false);
  });

  it('fromStatus() 429 is retryable', () => {
    const err = NetworkError.fromStatus(429);
    expect(err.statusCode).toBe(429);
    expect(err.retryable).toBe(true);
    expect(err.code).toBe('RATE_LIMITED');
  });

  it('timeout() factory', () => {
    const err = NetworkError.timeout(5000);
    expect(err.code).toBe('REQUEST_TIMEOUT');
    expect(err.message).toContain('5000');
    expect(err.retryable).toBe(true);
  });

  it('serializes to JSON with statusCode', () => {
    const err = NetworkError.fromStatus(404, 'Not found');
    const json = err.toJSON();
    expect(json.statusCode).toBe(404);
    expect(json.name).toBe('NetworkError');
  });
});
