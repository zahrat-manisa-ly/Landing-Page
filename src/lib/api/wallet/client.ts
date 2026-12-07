import {
  createAuthenticatedTransport,
  type AuthenticatedFetcher,
  type AuthenticatedTransport,
} from '../authenticated-transport.ts';
import { ApiError } from '../errors.ts';
import type { AccessTokenVault } from '../token-vault.ts';
import { assertWalletCursor, parseWalletHistoryPage, parseWalletSummaries } from './adapter.ts';
import type { WalletHistoryOptions, WalletHistoryPage, WalletSummary } from './types.ts';

export interface WalletApiOptions {
  baseUrl: string;
  fetcher?: AuthenticatedFetcher;
  vault?: AccessTokenVault;
  transport?: AuthenticatedTransport;
}

export interface WalletApi {
  wallets(signal?: AbortSignal): Promise<WalletSummary[]>;
  history(options?: WalletHistoryOptions, signal?: AbortSignal): Promise<WalletHistoryPage>;
}

export function createWalletApi(options: WalletApiOptions): WalletApi {
  const transport =
    options.transport ??
    createAuthenticatedTransport({
      baseUrl: options.baseUrl,
      ...(options.fetcher ? { fetcher: options.fetcher } : {}),
      ...(options.vault ? { vault: options.vault } : {}),
    });
  const { client, bearer } = transport;

  return {
    async wallets(signal) {
      const value = await transport.protected((token) =>
        client.GET('/api/v1/wallet/me/wallets', { headers: bearer(token), signal }),
      );
      return parseWalletSummaries(value);
    },
    async history(options = {}, signal) {
      if (
        options.limit !== undefined &&
        (!Number.isSafeInteger(options.limit) || options.limit < 1)
      )
        throw new ApiError('configuration');
      if (options.beforeJournalId) assertWalletCursor(options.beforeJournalId);
      if (options.walletId) assertWalletCursor(options.walletId);
      const value = await transport.protected((token) =>
        client.GET('/api/v1/wallet/me/history', {
          headers: bearer(token),
          params: {
            query: {
              ...(options.limit === undefined ? {} : { limit: options.limit }),
              ...(options.beforeJournalId ? { before_journal_id: options.beforeJournalId } : {}),
              ...(options.walletId ? { wallet_id: options.walletId } : {}),
            },
          },
          signal,
        }),
      );
      return parseWalletHistoryPage(value);
    },
  };
}
