import createClient from 'openapi-fetch';
import { ApiError } from './errors.ts';
import type { paths } from './generated/openapi.ts';
import { accessTokenVault, type AccessTokenVault } from './token-vault.ts';

export type AuthenticatedFetcher = (input: Request) => Promise<Response>;
export type ApiResult<T> =
  | { data: T; error?: never; response: Response }
  | { data?: never; error: unknown; response: Response };
type OpenApiClient = ReturnType<typeof createClient<paths>>;

export interface AuthenticatedTransportOptions {
  baseUrl: string;
  fetcher?: AuthenticatedFetcher;
  vault?: AccessTokenVault;
}

export interface AuthenticatedTransport {
  client: OpenApiClient;
  execute<T>(operation: () => Promise<ApiResult<T>>): Promise<NonNullable<T>>;
  executeVoid<T>(operation: () => Promise<ApiResult<T>>): Promise<void>;
  protected<T>(operation: (token: string) => Promise<ApiResult<T>>): Promise<NonNullable<T>>;
  protectedVoid<T>(operation: (token: string) => Promise<ApiResult<T>>): Promise<void>;
  bearer(token: string): { Authorization: string };
  setToken(token: string): void;
  clearToken(): void;
}

function normalizedBaseUrl(value: string): string {
  if (!value.trim()) throw new ApiError('configuration');
  let url: URL;
  try {
    url = new URL(
      value,
      typeof window === 'undefined' ? 'https://frontend.invalid' : window.location.origin,
    );
  } catch {
    throw new ApiError('configuration');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new ApiError('configuration');
  return url.toString().replace(/\/$/, '');
}

function apiError(response: Response): ApiError {
  const status = response.status;
  const code =
    status === 401 || status === 403
      ? 'unauthorized'
      : status === 404
        ? 'notFound'
        : status === 409 || status === 410
          ? 'expired'
          : status === 429
            ? 'rateLimited'
            : 'server';
  return new ApiError(code, status, response.headers.get('x-request-id') ?? undefined);
}

async function execute<T>(operation: () => Promise<ApiResult<T>>): Promise<NonNullable<T>> {
  try {
    const result = await operation();
    if (result.error !== undefined || !result.response.ok) throw apiError(result.response);
    if (result.data === undefined || result.data === null) throw new ApiError('invalidResponse');
    return result.data as NonNullable<T>;
  } catch (error) {
    if (error instanceof ApiError || (error instanceof Error && error.name === 'AbortError'))
      throw error;
    if (error instanceof SyntaxError) throw new ApiError('invalidResponse');
    throw new ApiError('network');
  }
}

async function executeVoid<T>(operation: () => Promise<ApiResult<T>>): Promise<void> {
  try {
    const result = await operation();
    if (result.error !== undefined || !result.response.ok) throw apiError(result.response);
  } catch (error) {
    if (error instanceof ApiError || (error instanceof Error && error.name === 'AbortError'))
      throw error;
    if (error instanceof SyntaxError) throw new ApiError('invalidResponse');
    throw new ApiError('network');
  }
}

function tokenFrom(value: unknown): string | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const token = (value as Record<string, unknown>).access_token;
  return typeof token === 'string' && token.length > 0 && token.length <= 32768 ? token : null;
}

export function createAuthenticatedTransport(
  options: AuthenticatedTransportOptions,
): AuthenticatedTransport {
  const vault = options.vault ?? accessTokenVault;
  const client = createClient<paths>({
    baseUrl: normalizedBaseUrl(options.baseUrl),
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    ...(options.fetcher ? { fetch: options.fetcher } : {}),
    headers: { Accept: 'application/json' },
  });
  let refreshPromise: Promise<string> | null = null;

  async function refresh(): Promise<string> {
    if (!refreshPromise) {
      refreshPromise = execute(() => client.POST('/api/v1/auth/refresh'))
        .then((data) => {
          const token = tokenFrom(data);
          if (!token) throw new ApiError('invalidResponse');
          vault.set(token);
          return token;
        })
        .catch((error) => {
          if (error instanceof ApiError && error.status === 401) vault.clear();
          throw error;
        })
        .finally(() => {
          refreshPromise = null;
        });
    }
    return refreshPromise;
  }

  async function withTokenResult<T, Result>(
    operation: (token: string) => Promise<ApiResult<T>>,
    resolve: (operation: () => Promise<ApiResult<T>>) => Promise<Result>,
  ): Promise<Result> {
    let token = vault.get() ?? (await refresh());
    try {
      return await resolve(() => operation(token));
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      if (vault.get() === token) vault.clear();
      token = vault.get() ?? (await refresh());
      try {
        return await resolve(() => operation(token));
      } catch (retryError) {
        if (retryError instanceof ApiError && retryError.status === 401 && vault.get() === token)
          vault.clear();
        throw retryError;
      }
    }
  }

  return {
    client,
    execute,
    executeVoid,
    protected: (operation) => withTokenResult(operation, (request) => execute(request)),
    protectedVoid: (operation) => withTokenResult(operation, (request) => executeVoid(request)),
    bearer: (token) => ({ Authorization: `Bearer ${token}` }),
    setToken: (token) => vault.set(token),
    clearToken: () => vault.clear(),
  };
}
