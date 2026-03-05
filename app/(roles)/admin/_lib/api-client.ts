import type { ApiErrorPayload, HttpMethod } from './types';

const API_PROXY_BASE = '/api/backend';

export async function apiRequest<T>(
  path: string,
  userId: string,
  method: HttpMethod = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${API_PROXY_BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': userId,
    },
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  });

  const text = await response.text();
  let data: T | ApiErrorPayload = {} as T;

  if (text) {
    try {
      data = JSON.parse(text) as T | ApiErrorPayload;
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok) {
    const err = data as ApiErrorPayload;
    throw new Error(err.error || err.message || `Request failed (${response.status})`);
  }

  return data as T;
}
