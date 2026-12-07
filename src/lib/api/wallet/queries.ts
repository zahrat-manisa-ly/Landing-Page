import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { walletQueryKey } from '../query-keys.ts';
import type { WalletApi } from './client.ts';

export const walletKeys = {
  all: walletQueryKey,
  wallets: () => [...walletQueryKey, 'wallets'] as const,
  history: (walletId: string | null, limit = 50) =>
    [...walletQueryKey, 'history', { walletId, limit }] as const,
};

export function createWalletContracts(api: WalletApi) {
  return {
    wallets: () =>
      queryOptions({
        queryKey: walletKeys.wallets(),
        queryFn: ({ signal }) => api.wallets(signal),
      }),
    history: (walletId: string | null, limit = 50) =>
      infiniteQueryOptions({
        queryKey: walletKeys.history(walletId, limit),
        queryFn: ({ pageParam, signal }) =>
          api.history({ limit, beforeJournalId: pageParam, walletId }, signal),
        initialPageParam: null as string | null,
        getNextPageParam: (page) => page.nextCursor ?? undefined,
      }),
  };
}
