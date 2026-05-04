'use client';

import { ApiError, ApiErrorPayload, ApiMethod, PaginatedQuery } from '../types';

const API_PROXY_BASE = '/api/backend';

function buildQuery(query?: PaginatedQuery) {
  if (!query) return '';

  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (typeof query.limit === 'number') params.set('limit', String(query.limit));
  if (typeof query.offset === 'number') params.set('offset', String(query.offset));

  const out = params.toString();
  return out ? `?${out}` : '';
}

async function parseResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let payload: T | ApiErrorPayload = {} as T;

  if (text) {
    try {
      payload = JSON.parse(text) as T | ApiErrorPayload;
    } catch {
      payload = { error: text };
    }
  }

  if (!response.ok) {
    const err = payload as ApiErrorPayload;
    throw new ApiError(
      response.status,
      err.error || err.message || `Request failed (${response.status})`,
      err,
    );
  }

  return payload as T;
}

export async function apiRequest<T>(options: {
  path: string;
  method?: ApiMethod;
  userId: string;
  body?: unknown;
  query?: PaginatedQuery;
}): Promise<T> {
  const { path, method = 'GET', userId, body, query } = options;
  const queryString = buildQuery(query);

  const response = await fetch(`${API_PROXY_BASE}${path}${queryString}`, {
    method,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': userId,
    },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });

  if (response.status === 204) return {} as T;

  return parseResponse<T>(response);
}

export async function apiFormRequest<T>(options: {
  path: string;
  method?: ApiMethod;
  userId: string;
  body: FormData;
}): Promise<T> {
  const { path, method = 'POST', userId, body } = options;

  const response = await fetch(`${API_PROXY_BASE}${path}`, {
    method,
    cache: 'no-store',
    headers: {
      'X-User-Id': userId,
    },
    body,
  });

  if (response.status === 204) return {} as T;

  return parseResponse<T>(response);
}

export async function apiBlobRequest(options: {
  path: string;
  userId: string;
}): Promise<Blob> {
  const response = await fetch(`${API_PROXY_BASE}${options.path}`, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      'X-User-Id': options.userId,
    },
  });

  if (!response.ok) await parseResponse(response);

  return response.blob();
}

export function normalizeErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) {
    return { title: 'Request failed', description: error instanceof Error ? error.message : 'Unknown error' };
  }

  if (error.status === 400) {
    return { title: 'Validation failed', description: error.message };
  }

  if (error.status === 401) {
    return { title: 'Missing X-User-Id', description: 'Set a Dev User ID in the top bar.' };
  }

  if (error.status === 403) {
    return { title: 'Insufficient permissions', description: 'Your user role cannot perform this action.' };
  }

  if (error.status === 404) {
    return { title: 'Not found', description: error.message };
  }

  if (error.status === 409) {
    const extra = error.payload?.matches ? ` Matches: ${JSON.stringify(error.payload.matches)}` : '';
    return { title: 'Conflict', description: `${error.message}${extra}` };
  }

  return { title: `Error ${error.status}`, description: error.message };
}
