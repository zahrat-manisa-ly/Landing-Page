import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { authKeys } from '../../src/lib/api/auth/queries.ts';
import { ApiError } from '../../src/lib/api/errors.ts';
import { notificationsQueryKey, walletQueryKey } from '../../src/lib/api/query-keys.ts';
import { createAccessTokenVault } from '../../src/lib/api/token-vault.ts';
import {
  mergeNotificationPages,
  parseNotificationCount,
  parseNotificationItem,
  parseNotificationPage,
  safeNotificationHref,
} from '../../src/lib/api/notifications/adapter.ts';
import {
  createNotificationsApi,
  type NotificationsApi,
} from '../../src/lib/api/notifications/client.ts';
import {
  createNotificationsContracts,
  notificationsKeys,
} from '../../src/lib/api/notifications/queries.ts';

const firstId = '018f0f8e-7f31-7cc8-8a2f-bf886a73d467';
const secondId = '018f0f8e-7f31-7cc8-8a2f-bf886a73d468';

const notificationWire = {
  id: firstId,
  type: 'wallet_update',
  body: 'Your wallet was updated.',
  url: '/en/account/wallet/?from=notification#balance',
  data: { ignored: 'private' },
  is_read: false,
  read_at: null,
  created_at: '2030-01-02T03:04:05.123Z',
};

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function invalidResponse(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'invalidResponse';
}

test('notification list uses protected cursor filters and discards arbitrary payload data', async () => {
  const vault = createAccessTokenVault();
  vault.set('notification-token');
  let requestSeen: Request | undefined;
  const api = createNotificationsApi({
    baseUrl: 'https://api.example.test',
    vault,
    fetcher: async (request) => {
      requestSeen = request;
      return json({ items: [notificationWire], next: 0, total: 2, is_read_count: 1 });
    },
  });

  const page = await api.list({ size: 20, cursor: 0, filter: 'unread' });
  const url = new URL(requestSeen!.url);
  assert.equal(requestSeen?.headers.get('authorization'), 'Bearer notification-token');
  assert.equal(url.searchParams.get('size'), '20');
  assert.equal(url.searchParams.get('cursor'), '0');
  assert.equal(url.searchParams.get('read_status'), 'unread');
  assert.equal(page.nextCursor, 0);
  assert.equal(page.items[0]?.href, '/en/account/wallet/?from=notification#balance');
  assert.equal(JSON.stringify(page).includes('private'), false);
});

test('notification parsing rejects malformed contracts and unsafe links are omitted', () => {
  assert.equal(safeNotificationHref('/ar/account/profile/'), '/ar/account/profile/');
  for (const unsafe of [
    'https://evil.example/path',
    '//evil.example/path',
    'javascript:alert(1)',
    '/\\evil.example/path',
    '/path\nheader',
  ])
    assert.equal(safeNotificationHref(unsafe), null);

  const malformed = [
    { ...notificationWire, id: 'bad' },
    { ...notificationWire, body: '' },
    { ...notificationWire, created_at: '2030-02-30T03:04:05Z' },
    { ...notificationWire, is_read: 'yes' },
    { ...notificationWire, data: [] },
    { ...notificationWire, extra: true },
  ];
  for (const value of malformed) assert.throws(() => parseNotificationItem(value), invalidResponse);
  assert.throws(
    () =>
      parseNotificationPage({
        items: [notificationWire],
        next: 1.5,
        total: 1,
        is_read_count: 0,
      }),
    invalidResponse,
  );
  assert.throws(() => parseNotificationCount({ updated: -1 }, 'updated'), invalidResponse);
});

test('notification page merging deduplicates shifting pages and rejects cursor cycles', () => {
  const first = parseNotificationPage({
    items: [notificationWire],
    next: 20,
    total: 2,
    is_read_count: 0,
  });
  const second = parseNotificationPage({
    items: [
      notificationWire,
      { ...notificationWire, id: secondId, body: 'A second update.', type: null },
    ],
    next: null,
    total: 2,
    is_read_count: 0,
  });
  assert.deepEqual(
    mergeNotificationPages([first, second]).items.map((item) => item.id),
    [firstId, secondId],
  );
  assert.throws(
    () => mergeNotificationPages([first, { ...second, nextCursor: 20 }]),
    invalidResponse,
  );
});

test('notification mutations use the expected methods and validate response counts', async () => {
  const vault = createAccessTokenVault();
  vault.set('notification-token');
  const requests: Request[] = [];
  const api = createNotificationsApi({
    baseUrl: 'https://api.example.test',
    vault,
    fetcher: async (request) => {
      requests.push(request);
      const url = new URL(request.url);
      if (request.method === 'PATCH' && url.pathname.endsWith(`/${firstId}/read`))
        return json({
          ...notificationWire,
          is_read: true,
          read_at: '2030-01-02T03:05:00Z',
        });
      if (request.method === 'PATCH') return json({ updated: 3 });
      if (request.method === 'DELETE' && url.pathname.endsWith(`/${firstId}`))
        return new Response(null, { status: 204 });
      return new Response(null, { status: 204 });
    },
  });

  assert.equal(await api.markRead(firstId), undefined);
  assert.equal(await api.markAllRead(), 3);
  await api.deleteOne(firstId);
  assert.equal(await api.deleteAll(), undefined);
  assert.deepEqual(
    requests.map((request) => request.method),
    ['PATCH', 'PATCH', 'DELETE', 'DELETE'],
  );
  assert.equal(
    requests.every(
      (request) => request.headers.get('authorization') === 'Bearer notification-token',
    ),
    true,
  );
});

test('protected void notification delete refreshes once and retries a 204 response', async () => {
  const vault = createAccessTokenVault();
  vault.set('expired-token');
  const authorization: Array<string | null> = [];
  let refreshes = 0;
  const api = createNotificationsApi({
    baseUrl: 'https://api.example.test',
    vault,
    fetcher: async (request) => {
      const url = new URL(request.url);
      if (url.pathname.endsWith('/auth/refresh')) {
        refreshes++;
        return json({ access_token: 'renewed-token', token_type: 'bearer' });
      }
      authorization.push(request.headers.get('authorization'));
      return authorization.length === 1
        ? json({ detail: 'expired' }, 401)
        : new Response(null, { status: 204 });
    },
  });

  await api.deleteOne(firstId);
  assert.equal(refreshes, 1);
  assert.deepEqual(authorization, ['Bearer expired-token', 'Bearer renewed-token']);
  assert.equal(vault.get(), 'renewed-token');
});

test('notification query contracts isolate filters and disable mutation retention', () => {
  const queryClient = new QueryClient();
  const contracts = createNotificationsContracts({} as never, queryClient);
  const unread = contracts.list('unread', 25);
  assert.deepEqual(unread.queryKey, notificationsKeys.list('unread', 25));
  assert.equal(unread.initialPageParam, null);
  for (const mutation of [
    contracts.markRead(),
    contracts.markAllRead(),
    contracts.deleteOne(),
    contracts.deleteAll(),
  ])
    assert.equal(mutation.gcTime, 0);
});

test('terminal notification authorization clears every private customer cache', async () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  queryClient.setQueryData(authKeys.session(), { kind: 'authenticated', user: { id: 'private' } });
  queryClient.setQueryData([...walletQueryKey, 'summary'], { balance: 'private' });
  queryClient.setQueryData([...notificationsQueryKey, 'list'], { body: 'private' });
  await queryClient
    .getMutationCache()
    .build(queryClient, { mutationFn: async () => ({ body: 'private' }), gcTime: Infinity })
    .execute(undefined);
  const api = {
    markRead: async () => {
      throw new ApiError('unauthorized', 401);
    },
  } as unknown as NotificationsApi;
  const contracts = createNotificationsContracts(api, queryClient);

  await assert.rejects(
    queryClient.getMutationCache().build(queryClient, contracts.markRead()).execute(firstId),
    (error) => error instanceof ApiError && error.code === 'unauthorized',
  );
  assert.deepEqual(queryClient.getQueryData(authKeys.session()), { kind: 'anonymous' });
  assert.equal(queryClient.getQueryData([...walletQueryKey, 'summary']), undefined);
  assert.equal(queryClient.getQueryData([...notificationsQueryKey, 'list']), undefined);
  assert.equal(queryClient.getMutationCache().getAll().length, 0);
});

test('notification permission denial retains the valid authenticated session', async () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const authenticated = { kind: 'authenticated', user: { id: 'private' } };
  queryClient.setQueryData(authKeys.session(), authenticated);
  const api = {
    markRead: async () => {
      throw new ApiError('unauthorized', 403);
    },
  } as unknown as NotificationsApi;
  const contracts = createNotificationsContracts(api, queryClient);

  await assert.rejects(
    queryClient.getMutationCache().build(queryClient, contracts.markRead()).execute(firstId),
    (error) => error instanceof ApiError && error.status === 403,
  );
  assert.deepEqual(queryClient.getQueryData(authKeys.session()), authenticated);
});

test('stale notification mutations invalidate the active list after a 404', async () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const key = notificationsKeys.list('all');
  queryClient.setQueryData(key, { pages: [], pageParams: [] });
  const api = {
    deleteOne: async () => {
      throw new ApiError('notFound', 404);
    },
  } as unknown as NotificationsApi;
  const contracts = createNotificationsContracts(api, queryClient);

  await assert.rejects(
    queryClient.getMutationCache().build(queryClient, contracts.deleteOne()).execute(firstId),
    (error) => error instanceof ApiError && error.code === 'notFound',
  );
  assert.equal(queryClient.getQueryState(key)?.isInvalidated, true);
});
