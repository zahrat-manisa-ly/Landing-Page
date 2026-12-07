import { ApiError } from '../errors.ts';
import { isDateOnly } from '../../domain/search.ts';
import type {
  WalletHistory,
  WalletHistoryItem,
  WalletHistoryPage,
  WalletSummary,
} from './types.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNED_INTEGER = /^-?(?:0|[1-9]\d*)$/;
const NONNEGATIVE_INTEGER = /^(?:0|[1-9]\d*)$/;

function invalid(): never {
  throw new ApiError('invalidResponse');
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function exact(item: Record<string, unknown>, keys: readonly string[]): void {
  if (Object.keys(item).some((key) => !keys.includes(key))) invalid();
}

function text(value: unknown, max = 200): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) invalid();
  return value;
}

function nullableText(value: unknown, max = 200): string | null {
  return value === null || value === undefined ? null : text(value, max);
}

function uuid(value: unknown): string {
  const result = text(value, 36);
  if (!UUID.test(result)) invalid();
  return result;
}

function nullableUuid(value: unknown): string | null {
  return value === null || value === undefined ? null : uuid(value);
}

function currency(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) invalid();
  return value;
}

function precision(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > 20) invalid();
  return value as number;
}

function integerString(value: unknown, nonnegative = false): string {
  if (
    typeof value !== 'string' ||
    value.length > 1000 ||
    !(nonnegative ? NONNEGATIVE_INTEGER : SIGNED_INTEGER).test(value)
  )
    invalid();
  return value;
}

function dateTime(value: unknown): string {
  const result = text(value, 64);
  if (
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(
      result,
    ) ||
    !isDateOnly(result.slice(0, 10)) ||
    !Number.isFinite(Date.parse(result))
  )
    invalid();
  return result;
}

function parseHistoryItem(value: unknown, model = false): WalletHistoryItem {
  const item = record(value);
  const keys = model
    ? [
        'journalId',
        'createdAt',
        'bookChangeMinor',
        'transactionKind',
        'withdrawalId',
        'action',
        'withdrawalStatus',
        'reversalOfId',
      ]
    : [
        'journal_id',
        'created_at',
        'book_change_minor',
        'transaction_kind',
        'withdrawal_id',
        'action',
        'withdrawal_status',
        'reversal_of_id',
      ];
  exact(item, keys);
  const get = (wire: string, ui: string) => item[model ? ui : wire];
  return {
    journalId: uuid(get('journal_id', 'journalId')),
    createdAt: dateTime(get('created_at', 'createdAt')),
    bookChangeMinor: integerString(get('book_change_minor', 'bookChangeMinor')),
    transactionKind: nullableText(get('transaction_kind', 'transactionKind')),
    withdrawalId: nullableUuid(get('withdrawal_id', 'withdrawalId')),
    action: nullableText(item.action),
    withdrawalStatus: nullableText(get('withdrawal_status', 'withdrawalStatus'), 100),
    reversalOfId: nullableUuid(get('reversal_of_id', 'reversalOfId')),
  };
}

export function parseWalletSummary(value: unknown): WalletSummary {
  const item = record(value);
  exact(item, [
    'currency_code',
    'book_balance_minor',
    'reserved_minor',
    'available_balance_minor',
    'wallet_id',
    'wallet_code',
    'currency_precision',
  ]);
  const walletCode = text(item.wallet_code, 12);
  if (!/^\d{12}$/.test(walletCode)) invalid();
  return {
    walletId: uuid(item.wallet_id),
    walletCode,
    currency: currency(item.currency_code),
    precision: precision(item.currency_precision),
    bookBalanceMinor: integerString(item.book_balance_minor),
    reservedMinor: integerString(item.reserved_minor, true),
    availableBalanceMinor: integerString(item.available_balance_minor),
  };
}

export function parseWalletSummaries(value: unknown): WalletSummary[] {
  if (!Array.isArray(value) || value.length > 100) invalid();
  const ids = new Set<string>();
  const currencies = new Set<string>();
  return value.map((candidate) => {
    const wallet = parseWalletSummary(candidate);
    if (ids.has(wallet.walletId) || currencies.has(wallet.currency)) invalid();
    ids.add(wallet.walletId);
    currencies.add(wallet.currency);
    return wallet;
  });
}

export function parseWalletHistoryPage(value: unknown): WalletHistoryPage {
  const page = record(value);
  exact(page, ['currency_code', 'items', 'next_before_journal_id']);
  if (!Array.isArray(page.items) || page.items.length > 5000) invalid();
  return {
    currency: currency(page.currency_code),
    items: page.items.map((item) => parseHistoryItem(item)),
    nextCursor: nullableUuid(page.next_before_journal_id),
  };
}

function validateHistoryPage(value: unknown): WalletHistoryPage {
  const page = record(value);
  exact(page, ['currency', 'items', 'nextCursor']);
  if (!Array.isArray(page.items) || page.items.length > 5000) invalid();
  return {
    currency: currency(page.currency),
    items: page.items.map((item) => parseHistoryItem(item, true)),
    nextCursor: nullableUuid(page.nextCursor),
  };
}

export function mergeWalletHistoryPages(pages: readonly WalletHistoryPage[]): WalletHistory {
  if (pages.length === 0) invalid();
  const parsed = pages.map(validateHistoryPage);
  const expectedCurrency = parsed[0]!.currency;
  const journalIds = new Set<string>();
  const cursors = new Set<string>();
  const items: WalletHistoryItem[] = [];
  for (const page of parsed) {
    if (page.currency !== expectedCurrency) invalid();
    if (page.nextCursor !== null) {
      if (cursors.has(page.nextCursor)) invalid();
      cursors.add(page.nextCursor);
    }
    for (const item of page.items) {
      if (journalIds.has(item.journalId)) invalid();
      journalIds.add(item.journalId);
      items.push(item);
    }
  }
  return { currency: expectedCurrency, items, nextCursor: parsed.at(-1)!.nextCursor };
}

export function assertWalletCursor(value: string): void {
  uuid(value);
}

export function formatWalletMinor(
  value: string,
  precisionValue: number,
  locale: 'en' | 'ar' = 'en',
): string {
  const minor = integerString(value);
  const decimals = precision(precisionValue);
  const negative = minor.startsWith('-');
  const digits = negative ? minor.slice(1) : minor;
  const padded = digits.padStart(decimals + 1, '0');
  const whole = decimals === 0 ? padded : padded.slice(0, -decimals);
  const fraction = decimals === 0 ? '' : padded.slice(-decimals);
  const thousands = locale === 'ar' ? '\u066c' : ',';
  const decimal = locale === 'ar' ? '\u066b' : '.';
  // Wallet and code digits stay ASCII in both locales to preserve exact financial values.
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
  return `${negative ? '-' : ''}${grouped}${fraction ? `${decimal}${fraction}` : ''}`;
}
