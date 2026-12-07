import { getQueryClient } from '../auth/query-client.ts';
import { getAuthenticatedTransport } from '../authenticated-runtime.ts';
import { createNotificationsApi } from './client.ts';
import { createNotificationsContracts } from './queries.ts';

let browserRuntime: ReturnType<typeof createNotificationsContracts> | undefined;

function createRuntime(): ReturnType<typeof createNotificationsContracts> {
  return createNotificationsContracts(
    createNotificationsApi({
      baseUrl: import.meta.env.PUBLIC_API_BASE_URL ?? '',
      transport: getAuthenticatedTransport(),
    }),
    getQueryClient(),
  );
}

export function getNotificationsContracts(): ReturnType<typeof createNotificationsContracts> {
  if (typeof window === 'undefined') return createRuntime();
  return (browserRuntime ??= createRuntime());
}
