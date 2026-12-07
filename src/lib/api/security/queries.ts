import { mutationOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
import { clearCustomerSession } from '../auth/queries.ts';
import { ApiError } from '../errors.ts';
import { securityQueryKey } from '../query-keys.ts';
import type { SecurityApi } from './client.ts';
import type { ChangePasswordInput } from './types.ts';

export const securityKeys = {
  all: securityQueryKey,
  trustedBrowsers: () => [...securityQueryKey, 'trusted-browsers'] as const,
};

export function createSecurityContracts(api: SecurityApi, queryClient: QueryClient) {
  const invalidate = () => queryClient.invalidateQueries({ queryKey: securityKeys.all });
  const protectedAction = async <Value>(operation: () => Promise<Value>): Promise<Value> => {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) clearCustomerSession(queryClient);
      throw error;
    }
  };
  const recoverRevocation = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'notFound') return invalidate();
  };

  return {
    trustedBrowsers: () =>
      queryOptions({
        queryKey: securityKeys.trustedBrowsers(),
        queryFn: ({ signal }) => protectedAction(() => api.trustedBrowsers(signal)),
      }),
    changePassword: () =>
      mutationOptions({
        mutationFn: (input: ChangePasswordInput) =>
          protectedAction(() => api.changePassword(input)),
        gcTime: 0,
      }),
    revokeTrustedBrowser: () =>
      mutationOptions({
        mutationFn: (id: string) => protectedAction(() => api.revokeTrustedBrowser(id)),
        onSuccess: invalidate,
        onError: recoverRevocation,
        gcTime: 0,
      }),
    revokeAllTrustedBrowsers: () =>
      mutationOptions({
        mutationFn: () => protectedAction(() => api.revokeAllTrustedBrowsers()),
        onSuccess: invalidate,
        onError: recoverRevocation,
        gcTime: 0,
      }),
  };
}
