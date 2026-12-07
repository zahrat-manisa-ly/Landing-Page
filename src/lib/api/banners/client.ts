import createClient from 'openapi-fetch';
import { ApiError } from '../errors.ts';
import type { paths } from '../generated/openapi.ts';
import { parseBanners } from './adapter.ts';
import type { Banner } from './types.ts';

export type BannerFetcher = (input: Request) => Promise<Response>;

export interface BannersApiOptions {
  baseUrl: string;
  fetcher?: BannerFetcher;
}

export interface BannersApi {
  list(signal?: AbortSignal): Promise<Banner[]>;
}

function baseUrl(value: string): string {
  if (!value.trim()) throw new ApiError('configuration');
  let url: URL;
  try {
    url = new URL(
      value,
      typeof window === 'undefined' ? 'https://frontend.invalid' : location.origin,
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
  return url.href.replace(/\/$/, '');
}

function responseError(response: Response): ApiError {
  const code =
    response.status === 429 ? 'rateLimited' : response.status >= 500 ? 'server' : 'invalidResponse';
  return new ApiError(code, response.status, response.headers.get('x-request-id') ?? undefined);
}

export function createBannersApi(options: BannersApiOptions): BannersApi {
  const client = createClient<paths>({
    baseUrl: baseUrl(options.baseUrl),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    headers: { Accept: 'application/json' },
    ...(options.fetcher ? { fetch: options.fetcher } : {}),
  });
  return {
    async list(signal) {
      try {
        const result = await client.GET('/api/v1/banners', { signal });
        if (result.error !== undefined || !result.response.ok) throw responseError(result.response);
        return parseBanners(result.data);
      } catch (error) {
        if (error instanceof ApiError || (error instanceof Error && error.name === 'AbortError'))
          throw error;
        if (error instanceof SyntaxError) throw new ApiError('invalidResponse');
        throw new ApiError('network');
      }
    },
  };
}
