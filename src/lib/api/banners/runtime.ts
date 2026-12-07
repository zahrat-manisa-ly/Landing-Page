import { createBannersApi } from './client.ts';
import { createBannerContracts } from './queries.ts';

let browserRuntime: ReturnType<typeof createBannerContracts> | undefined;

function createRuntime(): ReturnType<typeof createBannerContracts> {
  return createBannerContracts(
    createBannersApi({ baseUrl: import.meta.env.PUBLIC_API_BASE_URL ?? '' }),
  );
}

export function getBannerContracts(): ReturnType<typeof createBannerContracts> {
  if (typeof window === 'undefined') return createRuntime();
  return (browserRuntime ??= createRuntime());
}
