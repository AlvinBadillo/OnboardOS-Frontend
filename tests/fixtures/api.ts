import type { APIRequestContext, APIResponse } from '@playwright/test';

import { PlaywrightDataCleaner } from './cleanup';

type Primitive = string | number | boolean;
type QueryValue = Primitive | undefined;
type RoleName = 'admin' | 'account_manager' | 'onboarding_manager' | 'viewer';

type RequestOptions = {
  body?: unknown;
  query?: Record<string, QueryValue>;
  expectedStatus?: number | number[];
};

function normalizeExpectedStatus(expectedStatus?: number | number[]) {
  if (expectedStatus === undefined) return [200];
  return Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
}

function joinUrl(baseURL: string, path: string, query?: Record<string, QueryValue>) {
  const url = new URL(path.replace(/^\//, ''), `${baseURL.replace(/\/$/, '')}/`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined) continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function parseJson<T>(response: APIResponse): Promise<T> {
  const text = await response.text();
  return text ? (JSON.parse(text) as T) : ({} as T);
}

export class BackendApiSession {
  constructor(
    private readonly request: APIRequestContext,
    private readonly baseURL: string,
    readonly userId: string,
  ) {}

  private async send<T>(method: string, path: string, options: RequestOptions = {}) {
    const response = await this.request.fetch(joinUrl(this.baseURL, path, options.query), {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': this.userId,
      },
      data: options.body,
    });

    const expected = normalizeExpectedStatus(options.expectedStatus);
    if (!expected.includes(response.status())) {
      const body = await response.text();
      throw new Error(
        `${method} ${path} returned ${response.status()} instead of ${expected.join(', ')}: ${body}`,
      );
    }

    if (response.status() === 204) {
      return {} as T;
    }

    return parseJson<T>(response);
  }

  get<T>(path: string, options?: Omit<RequestOptions, 'body'>) {
    return this.send<T>('GET', path, options);
  }

  post<T>(path: string, options?: RequestOptions) {
    return this.send<T>('POST', path, options);
  }

  patch<T>(path: string, options?: RequestOptions) {
    return this.send<T>('PATCH', path, options);
  }

  delete<T>(path: string, options?: RequestOptions) {
    return this.send<T>('DELETE', path, options);
  }
}

export class ApiHelper {
  constructor(
    private readonly request: APIRequestContext,
    private readonly baseURL: string,
    private readonly prefix: string,
    private readonly cleaner: PlaywrightDataCleaner,
  ) {}

  forUser(userId: string) {
    return new BackendApiSession(this.request, this.baseURL, userId);
  }

  async forRole(role: RoleName) {
    const creds = roleCredentials(role);
    const response = await this.request.fetch(joinUrl(this.baseURL, '/auth/login'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      data: {
        email: creds.email,
        password: creds.password,
      },
    });

    if (!response.ok()) {
      const body = await response.text();
      throw new Error(`Role login failed for ${role}: HTTP ${response.status()} ${body}`);
    }

    const payload = await parseJson<{ user?: { user_id?: string } }>(response);
    const userId = payload?.user?.user_id?.trim() || '';
    if (!userId) {
      throw new Error(`Role login for ${role} succeeded but no user_id was returned.`);
    }

    return this.forUser(userId);
  }

  uniqueName(prefix: string) {
    return `${this.prefix}-${prefix}-${Math.random().toString(36).slice(2, 8)}`;
  }

  async cleanup() {
    await this.cleaner.cleanup();
  }
}

function roleCredentials(role: RoleName) {
  if (role === 'admin') {
    return {
      email: process.env.PW_ADMIN_EMAIL?.trim() || 'seed.admin@local.dev',
      password: process.env.PW_ADMIN_PASSWORD?.trim() || 'SeedUser123!',
    };
  }
  if (role === 'account_manager') {
    return {
      email: process.env.PW_ACCOUNT_MANAGER_EMAIL?.trim() || 'seed.account.manager@local.dev',
      password: process.env.PW_ACCOUNT_MANAGER_PASSWORD?.trim() || 'SeedUser123!',
    };
  }
  if (role === 'onboarding_manager') {
    return {
      email: process.env.PW_ONBOARDING_MANAGER_EMAIL?.trim() || 'seed.onboarding.manager@local.dev',
      password: process.env.PW_ONBOARDING_MANAGER_PASSWORD?.trim() || 'SeedUser123!',
    };
  }
  return {
    email: process.env.PW_VIEWER_EMAIL?.trim() || 'seed.viewer@local.dev',
    password: process.env.PW_VIEWER_PASSWORD?.trim() || 'SeedUser123!',
  };
}
