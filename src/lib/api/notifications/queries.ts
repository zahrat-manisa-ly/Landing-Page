import { infiniteQueryOptions, mutationOptions, type QueryClient } from '@tanstack/react-query';
import { clearCustomerSession } from '../auth/queries.ts';
import { ApiError } from '../errors.ts';
import { notificationsQueryKey } from '../query-keys.ts';
import type { NotificationsApi } from './client.ts';
import type { NotificationReadFilter } from './types.ts';

export const notificationsKeys = {
  all: notificationsQueryKey,
  list: (filter: NotificationReadFilter, size = 20) =>
    [...notificationsQueryKey, 'list', { filter, size }] as const,
};

export function createNotificationsContracts(api: NotificationsApi, queryClient: QueryClient) {
  const invalidate = () => queryClient.invalidateQueries({ queryKey: notificationsKeys.all });
  const protectedAction = async <Value>(operation: () => Promise<Value>): Promise<Value> => {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) clearCustomerSession(queryClient);
      throw error;
    }
  };
  const recoverMutation = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'notFound') return invalidate();
  };
  return {
    list: (filter: NotificationReadFilter = 'all', size = 20) =>
      infiniteQueryOptions({
        queryKey: notificationsKeys.list(filter, size),
        queryFn: ({ pageParam, signal }) =>
          protectedAction(() => api.list({ filter, size, cursor: pageParam }, signal)),
        initialPageParam: null as number | null,
        getNextPageParam: (page) => page.nextCursor ?? undefined,
      }),
    markRead: () =>
      mutationOptions({
        mutationFn: (id: string) => protectedAction(() => api.markRead(id)),
        onSuccess: invalidate,
        onError: recoverMutation,
        gcTime: 0,
      }),
    markAllRead: () =>
      mutationOptions({
        mutationFn: () => protectedAction(() => api.markAllRead()),
        onSuccess: invalidate,
        onError: recoverMutation,
        gcTime: 0,
      }),
    deleteOne: () =>
      mutationOptions({
        mutationFn: (id: string) => protectedAction(() => api.deleteOne(id)),
        onSuccess: invalidate,
        onError: recoverMutation,
        gcTime: 0,
      }),
    deleteAll: () =>
      mutationOptions({
        mutationFn: () => protectedAction(() => api.deleteAll()),
        onSuccess: invalidate,
        onError: recoverMutation,
        gcTime: 0,
      }),
  };
}
