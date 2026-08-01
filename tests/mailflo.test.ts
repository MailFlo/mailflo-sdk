import { describe, it, expect } from 'vitest';
import { MailFlo, AuthenticationError } from '../src/index.js';

describe('MailFlo constructor', () => {
  it('accepts a string API key', () => {
    const mailflo = new MailFlo('mf_test_abc123');
    expect(mailflo).toBeInstanceOf(MailFlo);
  });

  it('accepts an options object', () => {
    const mailflo = new MailFlo({ apiKey: 'mf_test_abc123' });
    expect(mailflo).toBeInstanceOf(MailFlo);
  });

  it('accepts a live key', () => {
    const mailflo = new MailFlo('mf_live_abc123');
    expect(mailflo).toBeInstanceOf(MailFlo);
  });

  it('throws AuthenticationError for missing key', () => {
    expect(() => new MailFlo({ apiKey: '' })).toThrow(AuthenticationError);
  });

  it('throws AuthenticationError for invalid key prefix', () => {
    expect(() => new MailFlo('re_invalid_key')).toThrow(AuthenticationError);
    expect(() => new MailFlo('re_invalid_key')).toThrow(/Invalid API key/);
  });

  it('has emails namespace', () => {
    const mailflo = new MailFlo('mf_test_abc123');
    expect(mailflo.emails).toBeDefined();
    expect(typeof mailflo.emails.send).toBe('function');
    expect(typeof mailflo.emails.get).toBe('function');
    expect(typeof mailflo.emails.list).toBe('function');
  });

  it('has batch namespace', () => {
    const mailflo = new MailFlo('mf_test_abc123');
    expect(mailflo.batch).toBeDefined();
    expect(typeof mailflo.batch.send).toBe('function');
  });

  it('has inbound namespace', () => {
    const mailflo = new MailFlo('mf_test_abc123');
    expect(mailflo.inbound).toBeDefined();
    expect(typeof mailflo.inbound.list).toBe('function');
    expect(typeof mailflo.inbound.get).toBe('function');
    expect(typeof mailflo.inbound.stream).toBe('function');
  });
});
