import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { authKeys } from '../../src/lib/api/auth/queries.ts';
import { ApiError } from '../../src/lib/api/errors.ts';
import { notificationsQueryKey, walletQueryKey } from '../../src/lib/api/query-keys.ts';
import { createAccessTokenVault } from '../../src/lib/api/token-vault.ts';
import {
  assertTrustedBrowserId,
  parseSecurityMessage,
  parseTrustedBrowsers,
} from '../../src/lib/api/security/adapter.ts';
import { createSecurityApi, type SecurityApi } from '../../src/lib/api/security/client.ts';
import { createSecurityContracts, securityKeys } from '../../src/lib/api/security/queries.ts';

const browserId = '5b997753-938d-4c94-aec6-f34a23af11e1';
const browserWire = {
  id: browserId,
  label: 'Personal laptop',
  created_at: '2030-01-02T03:04:05Z',
  last_used_at: '2030-02-03T04:05:06Z',
  expires_at: '2030-03-04T05:06:07Z',
  current: true,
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

test('password change sends protected credentials and does not retain the response message', async () => {
  const vault = createAccessTokenVault();
  vault.set('security-token');
  let requestSeen: Request | undefined;
  const api = createSecurityApi({
    baseUrl: 'https://api.example.test',
    vault,
    fetcher: async (request) => {
      requestSeen = request;
      return json({ message: 'Password changed' });
    },
  });

  assert.equal(
    await api.changePassword({
      currentPassword: 'old-password',
      newPassword: 'new-password',
      confirmPassword: 'new-password',
    }),
    undefined,
  );
  assert.equal(requestSeen?.method, 'POST');
  assert.equal(requestSeen?.headers.get('authorization'), 'Bearer security-token');
  assert.deepEqual(await requestSeen?.json(), {
    current_password: 'old-password',
    new_password: 'new-password',
    confirm_password: 'new-password',
  });
});

test('password change rejects invalid local input without requesting the backend', async () => {
  let requests = 0;
  const api = createSecurityApi({
    baseUrl: 'https://api.example.test',
    vault: createAccessTokenVault(),
    fetcher: async () => {
      requests++;
      return json({ message: 'unexpected' });
    },
  });

  await assert.rejects(
    api.changePassword({
      currentPassword: 'old-password',
      newPassword: 'too-short',
      confirmPassword: 'different',
    }),
    (error) => error instanceof ApiError && error.code === 'configuration',
  );
  assert.equal(requests, 0);
});

test('trusted browser parsing accepts declared metadata and rejects malformed contracts', () => {
  assert.deepEqual(parseTrustedBrowsers([browserWire]), [
    {
      id: browserId,
      label: 'Personal laptop',
      createdAt: browserWire.created_at,
      lastUsedAt: browserWire.last_used_at,
      expiresAt: browserWire.expires_at,
      current: true,
    },
  ]);
  assert.equal(parseTrustedBrowsers([{ ...browserWire, label: '' }])[0]?.label, '');
  assert.doesNotThrow(() => parseSecurityMessage({ message: '' }));
  assert.doesNotThrow(() => assertTrustedBrowserId(browserId));

  for (const value of [
    [{ ...browserWire, id: '../unsafe' }],
    [{ ...browserWire, created_at: '2030-02-30T03:04:05Z' }],
    [{ ...browserWire, current: 'yes' }],
    [{ ...browserWire, extra: true }],
    [{ ...browserWire, id: '.' }],
    [{ ...browserWire, id: '..' }],
    [browserWire, browserWire],
  ])
    assert.throws(() => parseTrustedBrowsers(value), invalidResponse);
  assert.throws(() => parseSecurityMessage({ message: 'ok', extra: true }), invalidResponse);
  assert.throws(
    () => assertTrustedBrowserId('../unsafe'),
    (error) => error instanceof ApiError && error.code === 'configuration',
  );
  assert.throws(
    () => assertTrustedBrowserId('..'),
    (error) => error instanceof ApiError && error.code === 'configuration',
  );
});

test('trusted browser operations use protected GET and DELETE requests', async () => {
  const vault = createAccessTokenVault();
  vault.set('security-token');
  const requests: Request[] = [];
  const api = createSecurityApi({
    baseUrl: 'https://api.example.test',
    vault,
    fetcher: async (request) => {
      requests.push(request);
      if (request.method === 'GET') return json([browserWire]);
      return new Response(null, { status: 204 });
    },
  });

  assert.equal((await api.trustedBrowsers())[0]?.id, browserId);
  assert.equal(await api.revokeTrustedBrowser(browserId), undefined);
  assert.equal(await api.revokeAllTrustedBrowsers(), undefined);
  assert.deepEqual(
    requests.map((request) => request.method),
    ['GET', 'DELETE', 'DELETE'],
  );
  assert.equal(new URL(requests[1]!.url).pathname, `/api/v1/auth/me/trusted-browsers/${browserId}`);
  assert.equal(new URL(requests[2]!.url).pathname, '/api/v1/auth/me/trusted-browsers');
  assert.equal(
    requests.every((request) => request.headers.get('authorization') === 'Bearer security-token'),
    true,
  );
});

test('trusted browser revocation refreshes once and retries the protected request', async () => {
  const vault = createAccessTokenVault();
  vault.set('expired-token');
  const authorization: Array<string | null> = [];
  let refreshes = 0;
  const api = createSecurityApi({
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

  await api.revokeTrustedBrowser(browserId);
  assert.equal(refreshes, 1);
  assert.deepEqual(authorization, ['Bearer expired-token', 'Bearer renewed-token']);
});

test('security query contracts use stable keys and retain no mutation data', () => {
  const queryClient = new QueryClient();
  const contracts = createSecurityContracts({} as never, queryClient);
  assert.deepEqual(contracts.trustedBrowsers().queryKey, securityKeys.trustedBrowsers());
  for (const mutation of [
    contracts.changePassword(),
    contracts.revokeTrustedBrowser(),
    contracts.revokeAllTrustedBrowsers(),
  ])
    assert.equal(mutation.gcTime, 0);
});

test('terminal security authorization clears every private customer cache', async () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  queryClient.setQueryData(authKeys.session(), { kind: 'authenticated', user: { id: 'private' } });
  queryClient.setQueryData([...walletQueryKey, 'summary'], { balance: 'private' });
  queryClient.setQueryData([...notificationsQueryKey, 'list'], { body: 'private' });
  queryClient.setQueryData(securityKeys.trustedBrowsers(), [{ label: 'private' }]);
  const api = {
    changePassword: async () => {
      throw new ApiError('unauthorized', 401);
    },
  } as unknown as SecurityApi;
  const contracts = createSecurityContracts(api, queryClient);

  await assert.rejects(
    queryClient.getMutationCache().build(queryClient, contracts.changePassword()).execute({
      currentPassword: 'old-password',
      newPassword: 'new-password',
      confirmPassword: 'new-password',
    }),
    (error) => error instanceof ApiError && error.status === 401,
  );
  assert.deepEqual(queryClient.getQueryData(authKeys.session()), { kind: 'anonymous' });
  assert.equal(queryClient.getQueryData([...walletQueryKey, 'summary']), undefined);
  assert.equal(queryClient.getQueryData([...notificationsQueryKey, 'list']), undefined);
  assert.equal(queryClient.getQueryData(securityKeys.trustedBrowsers()), undefined);
  assert.equal(queryClient.getMutationCache().getAll().length, 0);
});

test('security permission denial retains the valid authenticated session', async () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const authenticated = { kind: 'authenticated', user: { id: 'private' } };
  queryClient.setQueryData(authKeys.session(), authenticated);
  const api = {
    revokeTrustedBrowser: async () => {
      throw new ApiError('unauthorized', 403);
    },
  } as unknown as SecurityApi;
  const contracts = createSecurityContracts(api, queryClient);

  await assert.rejects(
    queryClient
      .getMutationCache()
      .build(queryClient, contracts.revokeTrustedBrowser())
      .execute(browserId),
    (error) => error instanceof ApiError && error.status === 403,
  );
  assert.deepEqual(queryClient.getQueryData(authKeys.session()), authenticated);
});

test('stale trusted-browser revocation invalidates the active list after a 404', async () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  queryClient.setQueryData(securityKeys.trustedBrowsers(), [browserWire]);
  const api = {
    revokeTrustedBrowser: async () => {
      throw new ApiError('notFound', 404);
    },
  } as unknown as SecurityApi;
  const contracts = createSecurityContracts(api, queryClient);

  await assert.rejects(
    queryClient
      .getMutationCache()
      .build(queryClient, contracts.revokeTrustedBrowser())
      .execute(browserId),
    (error) => error instanceof ApiError && error.status === 404,
  );
  assert.equal(queryClient.getQueryState(securityKeys.trustedBrowsers())?.isInvalidated, true);
});
