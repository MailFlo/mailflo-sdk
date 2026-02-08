import { AuthenticationError } from './errors/AuthenticationError.js';
import { NetworkError } from './errors/NetworkError.js';
import type { ApiErrorResponse } from './types/index.js';

export interface RestClientOptions {
  apiKey: string;
  baseUrl: string;
  timeout: number;
  retryAttempts: number;
}

export class RestClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeout: number;
  private readonly retryAttempts: number;

  constructor(options: RestClientOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.timeout = options.timeout;
    this.retryAttempts = options.retryAttempts;
  }

  async request<T>(
    method: string,
    path: string,
    options: {
      body?: unknown;
      query?: Record<string, string | number | undefined>;
    } = {}
  ): Promise<T> {
    const url = this.buildUrl(path, options.query);
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= this.retryAttempts; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeout);

        try {
          const response = await fetch(url, {
            method,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${this.apiKey}`,
            },
            body: options.body ? JSON.stringify(options.body) : undefined,
            signal: controller.signal,
          });

          return await this.handleResponse<T>(response);
        } finally {
          clearTimeout(timeoutId);
        }
      } catch (error) {
        lastError = error as Error;

        // Don't retry auth errors or non-retryable errors
        if (error instanceof AuthenticationError) throw error;
        if (error instanceof NetworkError && !error.retryable) throw error;

        // Don't retry if we've exhausted attempts
        if (attempt >= this.retryAttempts) break;

        // Wait before retrying (exponential backoff)
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 500));
      }
    }

    throw lastError;
  }

  get<T>(path: string, query?: Record<string, string | number | undefined>): Promise<T> {
    return this.request<T>('GET', path, { query });
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, { body });
  }

  private buildUrl(path: string, query?: Record<string, string | number | undefined>): string {
    const url = new URL(path, this.baseUrl);

    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    return url.toString();
  }

  private async handleResponse<T>(response: Response): Promise<T> {
    if (response.status === 401) throw AuthenticationError.unauthorized();
    if (response.status === 403) throw AuthenticationError.forbidden();

    if (!response.ok) {
      let errorMessage: string | undefined;
      try {
        const errorBody = (await response.json()) as ApiErrorResponse;
        errorMessage = errorBody.error;
      } catch {
        // Ignore JSON parse errors
      }
      throw NetworkError.fromStatus(response.status, errorMessage);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    try {
      const json = await response.json();
      if (json && typeof json === 'object' && 'success' in json && 'data' in json) {
        if ('pagination' in json) {
          return { data: json.data, pagination: json.pagination } as T;
        }
        return json.data as T;
      }
      return json as T;
    } catch {
      throw new NetworkError('Failed to parse response', 'PARSE_ERROR', { retryable: false });
    }
  }
}
