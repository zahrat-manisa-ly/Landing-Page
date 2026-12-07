import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAuthApi } from '../../src/lib/api/auth/client.ts';
import { createAuthenticatedTransport } from '../../src/lib/api/authenticated-transport.ts';
import { ApiError } from '../../src/lib/api/errors.ts';
import { createAccessTokenVault } from '../../src/lib/api/token-vault.ts';
import {
  formatWalletMinor,
  mergeWalletHistoryPages,
  parseWalletHistoryPage,
  parseWalletSummary,
} from '../../src/lib/api/wallet/adapter.ts';
import { createWalletApi } from '../../src/lib/api/wallet/client.ts';
import { createWalletContracts, walletKeys } from '../../src/lib/api/wallet/queries.ts';
import type { WalletHistoryPage } from '../../src/lib/api/wallet/types.ts';

const walletId = '018f0f8e-7f31-7cc8-8a2f-bf886a73d467';
const journalOne = '018f0f8e-7f31-7cc8-8a2f-bf886a73d468';
const journalTwo = '018f0f8e-7f31-7cc8-8a2f-bf886a73d469';
const journalThree = '018f0f8e-7f31-7cc8-8a2f-bf886a73d46a';

const summaryWire = {
  currency_code: 'LYD',
  currency_precision: 2,
  book_balance_minor: '900719925474099312345',
  reserved_minor: '25',
  available_balance_minor: '-900719925474099300000',
  wallet_id: walletId,
  wallet_code: '001234567890',
};

const historyItemWire = {
  journal_id: journalOne,
  created_at: '2030-01-02T03:04:05.123Z',
  book_change_minor: '-123456',
  transaction_kind: 'payment',
  withdrawal_id: null,
  action: null,
  withdrawal_status: null,
  reversal_of_id: null,
};

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json', 'x-request-id': 'wallet-request' },
  });
}

function path(request: Request): string {
  return new URL(request.url).pathname;
}

function invalidResponse(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'invalidResponse';
}

test('wallet list request uses protected transport and preserves exact minor strings', async () => {
  const vault = createAccessTokenVault();
  vault.set('wallet-token');
  let requestSeen: Request | undefined;
  const api = createWalletApi({
    baseUrl: 'https://api.example.test',
    vault,
    fetcher: async (request) => {
      requestSeen = request;
      return json([summaryWire]);
    },
  });

  const [summary] = await api.wallets();
  assert.equal(requestSeen?.headers.get('authorization'), 'Bearer wallet-token');
  assert.equal(requestSeen?.headers.get('accept'), 'application/json');
  assert.equal(requestSeen?.credentials, 'include');
  assert.equal(requestSeen?.cache, 'no-store');
  assert.equal(requestSeen?.redirect, 'error');
  assert.equal(summary?.bookBalanceMinor, '900719925474099312345');
  assert.equal(summary?.precision, 2);
  assert.equal(JSON.stringify(summary).includes('wallet-token'), false);
});

test('auth and wallet share one in-flight refresh through a shared transport', async () => {
  const vault = createAccessTokenVault();
  let refreshCount = 0;
  const transport = createAuthenticatedTransport({
    baseUrl: 'https://api.example.test',
    vault,
    fetcher: async (request) => {
      if (path(request) === '/api/v1/auth/refresh') {
        refreshCount++;
        await Promise.resolve();
        return json({ access_token: 'shared-token', token_type: 'bearer' });
      }
      assert.equal(request.headers.get('authorization'), 'Bearer shared-token');
      if (path(request) === '/api/v1/wallet/me/wallets') return json([summaryWire]);
      return json({ id: 'profile' });
    },
  });
  const auth = createAuthApi({ baseUrl: 'https://api.example.test', transport });
  const wallet = createWalletApi({ baseUrl: 'https://api.example.test', transport });

  await Promise.all([auth.currentUser(), wallet.wallets()]);
  assert.equal(refreshCount, 1);
  assert.equal(vault.get(), 'shared-token');
});

test('wallet validation rejects malformed summary values', () => {
  const malformed = [
    { ...summaryWire, currency_code: 'usd' },
    { ...summaryWire, currency_precision: -1 },
    { ...summaryWire, wallet_id: 'not-a-uuid' },
    { ...summaryWire, wallet_code: '123' },
    { ...summaryWire, book_balance_minor: '1.00' },
    { ...summaryWire, reserved_minor: '-1' },
    { ...summaryWire, available_balance_minor: 42 },
  ];
  for (const value of malformed) assert.throws(() => parseWalletSummary(value), invalidResponse);
});

test('wallet amount formatting is lossless across currency precisions', () => {
  assert.equal(formatWalletMinor('0', 2), '0.00');
  assert.equal(formatWalletMinor('-123456', 2), '-1,234.56');
  assert.equal(formatWalletMinor('900719925474099312345', 2), '9,007,199,254,740,993,123.45');
  assert.equal(formatWalletMinor('-123456', 2, 'ar'), '-1\u066c234\u066b56');
  assert.equal(formatWalletMinor('123456', 3), '123.456');
  assert.equal(formatWalletMinor('123456', 0), '123,456');
});

test('history validates records, optional UUIDs, cursor, and date-time values', () => {
  const page = parseWalletHistoryPage({
    currency_code: 'LYD',
    items: [historyItemWire],
    next_before_journal_id: journalTwo,
  });
  assert.equal(page.items[0]?.bookChangeMinor, '-123456');
  assert.equal(page.nextCursor, journalTwo);

  const malformed = [
    { ...historyItemWire, journal_id: 'bad' },
    { ...historyItemWire, created_at: '2030-99-99T03:04:05Z' },
    { ...historyItemWire, created_at: '2030-02-30T03:04:05Z' },
    { ...historyItemWire, book_change_minor: '12.34' },
    { ...historyItemWire, withdrawal_id: 'bad' },
  ];
  for (const item of malformed)
    assert.throws(
      () =>
        parseWalletHistoryPage({
          currency_code: 'LYD',
          items: [item],
          next_before_journal_id: null,
        }),
      invalidResponse,
    );
  assert.throws(
    () =>
      parseWalletHistoryPage({
        currency_code: 'LYD',
        items: [],
        next_before_journal_id: 'bad',
      }),
    invalidResponse,
  );
});

function page(journalId: string, nextCursor: string | null): WalletHistoryPage {
  return parseWalletHistoryPage({
    currency_code: 'LYD',
    items: [{ ...historyItemWire, journal_id: journalId }],
    next_before_journal_id: nextCursor,
  });
}

test('history page merging rejects duplicate records, cursors, currency changes, and corruption', () => {
  const first = page(journalOne, journalTwo);
  const second = page(journalTwo, journalThree);
  assert.deepEqual(
    mergeWalletHistoryPages([first, second]).items.map((item) => item.journalId),
    [journalOne, journalTwo],
  );
  assert.throws(() => mergeWalletHistoryPages([first, page(journalOne, null)]), invalidResponse);
  assert.throws(
    () => mergeWalletHistoryPages([first, page(journalTwo, journalTwo)]),
    invalidResponse,
  );
  assert.throws(
    () => mergeWalletHistoryPages([first, { ...second, currency: 'EUR' } as WalletHistoryPage]),
    invalidResponse,
  );
  assert.throws(
    () =>
      mergeWalletHistoryPages([
        first,
        { ...second, items: [{ ...second.items[0]!, bookChangeMinor: 'invalid' }] },
      ]),
    invalidResponse,
  );
});

test('history sends validated cursor pagination and exposes stable TanStack keys', async () => {
  const vault = createAccessTokenVault();
  vault.set('history-token');
  let requestUrl = '';
  const api = createWalletApi({
    baseUrl: 'https://api.example.test',
    vault,
    fetcher: async (request) => {
      requestUrl = request.url;
      return json({ currency_code: 'LYD', items: [], next_before_journal_id: null });
    },
  });
  await api.history({ limit: 25, beforeJournalId: journalOne, walletId });
  const url = new URL(requestUrl);
  assert.equal(url.searchParams.get('limit'), '25');
  assert.equal(url.searchParams.get('before_journal_id'), journalOne);
  assert.equal(url.searchParams.get('wallet_id'), walletId);
  assert.equal(url.searchParams.has('access_token'), false);

  const contracts = createWalletContracts(api);
  assert.deepEqual(contracts.wallets().queryKey, walletKeys.wallets());
  const history = contracts.history(walletId, 25);
  assert.deepEqual(history.queryKey, walletKeys.history(walletId, 25));
  assert.equal(history.initialPageParam, null);
  assert.equal(history.getNextPageParam?.(page(journalOne, journalTwo), [], null, []), journalTwo);
});
