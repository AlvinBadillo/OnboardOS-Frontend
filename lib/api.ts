'use client';

import { ApiError, ApiErrorPayload, ApiMethod, PaginatedQuery, TemplatePublishValidationIssue } from '../types';
import type { AuthUser, LoginResponse } from '../types';
import { DEV_USER_STORAGE_KEY } from './dev-user';

const API_PROXY_BASE = '/api/backend';
const DEV_AUTH_ENABLED = process.env.NEXT_PUBLIC_DEV_AUTH_ENABLED === 'true';

function buildQuery(query?: PaginatedQuery) {
  if (!query) return '';

  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.client_id) params.set('client_id', query.client_id);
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
  userId?: string;
  body?: unknown;
  query?: PaginatedQuery;
}): Promise<T> {
  const { path, method = 'GET', userId, body, query } = options;
  const queryString = buildQuery(query);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const devUserId = getDevUserId(userId);
  if (devUserId) headers['X-User-Id'] = devUserId;

  const response = await fetch(`${API_PROXY_BASE}${path}${queryString}`, {
    method,
    cache: 'no-store',
    credentials: 'include',
    headers,
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });

  if (response.status === 204) return {} as T;

  return parseResponse<T>(response);
}

export async function apiFormRequest<T>(options: {
  path: string;
  method?: Exclude<ApiMethod, 'GET'>;
  userId?: string;
  body: FormData;
}): Promise<T> {
  const { path, method = 'POST', userId, body } = options;
  const headers: Record<string, string> = {};
  const devUserId = getDevUserId(userId);
  if (devUserId) headers['X-User-Id'] = devUserId;

  const response = await fetch(`${API_PROXY_BASE}${path}`, {
    method,
    cache: 'no-store',
    credentials: 'include',
    headers,
    body,
  });

  if (response.status === 204) return {} as T;

  return parseResponse<T>(response);
}

export async function apiBlobRequest(options: {
  path: string;
  method?: Extract<ApiMethod, 'GET' | 'POST'>;
  userId?: string;
}): Promise<Blob> {
  const { path, method = 'GET', userId } = options;
  const headers: Record<string, string> = {};
  const devUserId = getDevUserId(userId);
  if (devUserId) headers['X-User-Id'] = devUserId;

  const response = await fetch(`${API_PROXY_BASE}${path}`, {
    method,
    cache: 'no-store',
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    await parseResponse<never>(response);
  }

  return response.blob();
}

export async function loginRequest(email: string, password: string): Promise<LoginResponse> {
  return apiRequest<LoginResponse>({
    path: '/auth/login',
    method: 'POST',
    body: { email, password },
  });
}

export async function logoutRequest(): Promise<void> {
  await apiRequest<Record<string, never>>({ path: '/auth/logout', method: 'POST' });
}

export async function getCurrentUser(): Promise<AuthUser> {
  return apiRequest<AuthUser>({ path: '/auth/me' });
}

function getDevUserId(explicitUserId?: string) {
  if (!DEV_AUTH_ENABLED) return '';
  const explicit = explicitUserId?.trim();
  if (explicit) return explicit;
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(DEV_USER_STORAGE_KEY)?.trim() || '';
}

export function normalizeErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) {
    return { title: 'Request failed', description: error instanceof Error ? error.message : 'Unknown error' };
  }

  if (error.status === 400) {
    const validationIssues = error.payload?.validation_errors || [];
    if (validationIssues.length > 0) {
      return {
        title: 'Validation failed',
        description: validationIssues.map((issue) => issue.message).join(' '),
      };
    }
    return { title: 'Validation failed', description: error.message };
  }

  if (error.status === 401) {
    return { title: 'Sign in required', description: 'Log in again to continue.' };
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

export function getTemplatePublishValidationIssues(error: unknown): TemplatePublishValidationIssue[] {
  if (!(error instanceof ApiError)) return [];
  return error.payload?.validation_errors || [];
}
