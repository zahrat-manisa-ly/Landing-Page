import type { components } from '../generated/openapi.ts';

type Schemas = components['schemas'];

export type WalletSummaryWire = Schemas['CurrencyWalletSummary'];
export type WalletHistoryItemWire = Schemas['CustomerWalletHistoryItem'];
export type WalletHistoryPageWire = Schemas['CustomerWalletHistoryResponse'];

export type WalletCurrency = string;

export interface WalletSummary {
  walletId: string;
  walletCode: string;
  currency: WalletCurrency;
  precision: number;
  bookBalanceMinor: string;
  reservedMinor: string;
  availableBalanceMinor: string;
}

export interface WalletHistoryItem {
  journalId: string;
  createdAt: string;
  bookChangeMinor: string;
  transactionKind: string | null;
  withdrawalId: string | null;
  action: string | null;
  withdrawalStatus: string | null;
  reversalOfId: string | null;
}

export interface WalletHistoryPage {
  currency: WalletCurrency;
  items: WalletHistoryItem[];
  nextCursor: string | null;
}

export interface WalletHistory {
  currency: WalletCurrency;
  items: WalletHistoryItem[];
  nextCursor: string | null;
}

export interface WalletHistoryOptions {
  limit?: number;
  beforeJournalId?: string | null;
  walletId?: string | null;
}
