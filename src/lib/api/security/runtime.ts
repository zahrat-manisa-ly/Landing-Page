import { getAuthenticatedTransport } from '../authenticated-runtime.ts';
import { getQueryClient } from '../auth/query-client.ts';
import { createSecurityApi } from './client.ts';
import { createSecurityContracts } from './queries.ts';

let browserRuntime: ReturnType<typeof createSecurityContracts> | undefined;

function createRuntime(): ReturnType<typeof createSecurityContracts> {
  return createSecurityContracts(
    createSecurityApi({
      baseUrl: import.meta.env.PUBLIC_API_BASE_URL ?? '',
      transport: getAuthenticatedTransport(),
    }),
    getQueryClient(),
  );
}

export function getSecurityContracts(): ReturnType<typeof createSecurityContracts> {
  if (typeof window === 'undefined') return createRuntime();
  return (browserRuntime ??= createRuntime());
}
