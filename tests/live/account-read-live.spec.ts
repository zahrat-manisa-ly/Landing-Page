import { expect, test, type BrowserContext, type Page, type Response } from '@playwright/test';
import { temporaryAccessTokenStorageKey } from '../../src/lib/api/token-vault.ts';

const apiOrigin = process.env.LIVE_API_BASE_URL?.replace(/\/$/, '');
const enabled = process.env.LIVE_ACCOUNT_READ_ONLY === '1';
const storageMode = process.env.LIVE_AUTH_ACCESS_TOKEN_STORAGE ?? 'memory';
const frontendOrigin = 'http://localhost:4321';

if (!apiOrigin) throw new Error('LIVE_API_BASE_URL is required for live backend tests.');

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

function isApiResponse(response: Response, path: string, method: string): boolean {
  const url = new URL(response.url());
  return (
    url.origin === new URL(apiOrigin!).origin &&
    url.pathname === path &&
    response.request().method() === method
  );
}

function waitForApi(page: Page, path: string, method = 'GET'): Promise<Response> {
  return page.waitForResponse((response) => isApiResponse(response, path, method), {
    timeout: 20000,
  });
}

function assertCors(response: Response): void {
  expect(response.headers()['access-control-allow-origin']).toBe(frontendOrigin);
  expect(response.headers()['access-control-allow-credentials']).toBe('true');
}

async function storageKeys(page: Page): Promise<{ local: string[]; session: string[] }> {
  return page.evaluate(() => ({
    local: Object.keys(localStorage).sort(),
    session: Object.keys(sessionStorage).sort(),
  }));
}

async function assertStoragePolicy(page: Page): Promise<void> {
  const keys = await storageKeys(page);
  expect(keys.session).toEqual([]);
  expect(keys.local).toEqual(storageMode === 'local' ? [temporaryAccessTokenStorageKey] : []);
}

async function openAccountPage(
  page: Page,
  path: string,
  endpointPaths: readonly string[],
): Promise<void> {
  const currentUser = waitForApi(page, '/api/v1/auth/me');
  const refresh =
    storageMode === 'memory' ? waitForApi(page, '/api/v1/auth/refresh', 'POST') : undefined;
  const endpoints = endpointPaths.map((endpoint) => waitForApi(page, endpoint));

  await page.goto(path, { waitUntil: 'domcontentloaded' });
  if (refresh) {
    const response = await refresh;
    expect(response.status()).toBe(200);
    assertCors(response);
  }
  const sessionResponse = await currentUser;
  expect(sessionResponse.status()).toBe(200);
  assertCors(sessionResponse);
  for (const responsePromise of endpoints) {
    const response = await responsePromise;
    expect(response.status()).toBe(200);
    assertCors(response);
  }
  await assertStoragePolicy(page);
}

async function httpOnlyCookies(context: BrowserContext) {
  const cookies = await context.cookies([
    apiOrigin!,
    `${apiOrigin}/api/v1/auth/`,
    `${apiOrigin}/api/v1/auth/refresh`,
  ]);
  const unique = new Map(cookies.map((cookie) => [cookieKey(cookie), cookie]));
  return [...unique.values()].filter((cookie) => cookie.httpOnly);
}

function cookieKey(cookie: { name: string; domain: string; path: string }): string {
  return `${cookie.name}\n${cookie.domain}\n${cookie.path}`;
}

async function attemptLogout(page: Page): Promise<Response | null> {
  const trigger = page.locator('.account-menu summary');
  if (!(await trigger.isVisible().catch(() => false))) return null;
  await trigger.click();
  const button = page.locator('.account-popover').getByRole('button', { name: 'Sign out' });
  if (!(await button.isVisible().catch(() => false))) return null;
  const response = waitForApi(page, '/api/v1/auth/logout', 'POST');
  await button.click();
  return response;
}

async function ensureServerSessionEnded(page: Page): Promise<void> {
  const result = await page.evaluate(async (origin) => {
    const refreshRequest = () =>
      fetch(`${origin}/api/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
    let refresh = await refreshRequest();
    if (refresh.status === 401) return { refreshStatus: 401, logoutStatus: null, finalStatus: 401 };
    if (!refresh.ok)
      return { refreshStatus: refresh.status, logoutStatus: null, finalStatus: null };

    let value: unknown;
    try {
      value = await refresh.json();
    } catch {
      return { refreshStatus: refresh.status, logoutStatus: null, finalStatus: null };
    }
    const token =
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      typeof (value as Record<string, unknown>).access_token === 'string'
        ? ((value as Record<string, unknown>).access_token as string)
        : null;
    if (!token) return { refreshStatus: refresh.status, logoutStatus: null, finalStatus: null };

    const logout = await fetch(`${origin}/api/v1/auth/logout?all=false`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
    refresh = await refreshRequest();
    return { refreshStatus: 200, logoutStatus: logout.status, finalStatus: refresh.status };
  }, apiOrigin);

  expect(result.refreshStatus === 401 || result.refreshStatus === 200).toBe(true);
  if (result.refreshStatus === 200) expect(result.logoutStatus).toBe(200);
  expect(result.finalStatus).toBe(401);
}

test('authenticated account pages match live read-only contracts', async ({ context, page }) => {
  test.skip(!enabled, 'Set LIVE_ACCOUNT_READ_ONLY=1 for the manual authenticated live gate.');
  test.setTimeout(8 * 60 * 1000);

  let cleanupCompleted = false;
  const unexpectedMutations: string[] = [];
  const approvedMutations = new Set([
    '/api/v1/auth/login',
    '/api/v1/auth/refresh',
    '/api/v1/auth/logout',
  ]);
  await page.route(`${apiOrigin}/api/v1/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method())) return route.continue();
    const approvedPath = approvedMutations.has(url.pathname);
    const approvedQuery =
      url.pathname === '/api/v1/auth/logout'
        ? [...url.searchParams.keys()].every((key) => key === 'all') &&
          (url.searchParams.get('all') === null || url.searchParams.get('all') === 'false')
        : url.search === '';
    if (!approvedPath || request.method() !== 'POST' || !approvedQuery) {
      unexpectedMutations.push(`${request.method()} ${url.pathname}`);
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });

  try {
    await page.goto('/en/auth/sign-in/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
    const cookiesBeforeLogin = new Map(
      (await httpOnlyCookies(context)).map((cookie) => [cookieKey(cookie), cookie.value]),
    );

    // Credentials are entered manually in the headed browser so they never enter test artifacts.
    await expect(page.getByRole('heading', { name: 'You are signed in.' })).toBeVisible({
      timeout: 5 * 60 * 1000,
    });
    await assertStoragePolicy(page);

    const cookiesBeforeNavigation = await httpOnlyCookies(context);
    const authCookies = cookiesBeforeNavigation.filter(
      (cookie) => cookiesBeforeLogin.get(cookieKey(cookie)) !== cookie.value,
    );
    if (storageMode === 'memory') {
      expect(authCookies.length > 0).toBe(true);
      expect(authCookies.every((cookie) => cookie.secure)).toBe(true);
      expect(authCookies.some((cookie) => cookie.sameSite === 'None')).toBe(true);
    }
    const cookieValuesBefore = new Map(
      authCookies.map((cookie) => [cookieKey(cookie), cookie.value]),
    );

    await openAccountPage(page, '/en/account/profile/', []);
    await expect(page.getByRole('heading', { name: 'Your name' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);

    await openAccountPage(page, '/en/account/wallet/', [
      '/api/v1/wallet/me/wallets',
      '/api/v1/wallet/me/history',
    ]);
    await expect(page.getByRole('heading', { name: 'Wallet history' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);

    await openAccountPage(page, '/en/account/notifications/', ['/api/v1/notifications/me']);
    await expect(page.getByRole('heading', { name: 'Your notifications' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);

    await openAccountPage(page, '/en/account/security/', ['/api/v1/auth/me/trusted-browsers']);
    await expect(page.getByRole('heading', { name: 'Change your password' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Browsers you have trusted' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);

    if (storageMode === 'memory') {
      const cookiesAfterNavigation = await httpOnlyCookies(context);
      const authCookiesAfter = cookiesAfterNavigation.filter((cookie) =>
        cookieValuesBefore.has(cookieKey(cookie)),
      );
      expect(authCookiesAfter.length > 0).toBe(true);
      const rotated = authCookiesAfter.some(
        (cookie) => cookieValuesBefore.get(cookieKey(cookie)) !== cookie.value,
      );
      expect(rotated).toBe(true);
    }

    const logoutResponse = await attemptLogout(page);
    expect(logoutResponse).not.toBeNull();
    expect(logoutResponse?.status()).toBe(200);
    if (logoutResponse) assertCors(logoutResponse);
    await expect(
      page.locator('.desktop-session').getByRole('link', { name: 'Sign in' }),
    ).toBeVisible();
    expect(await storageKeys(page)).toEqual({ local: [], session: [] });
    const cookiesAfterLogout = await httpOnlyCookies(context);
    expect(cookiesAfterLogout.some((cookie) => cookieValuesBefore.has(cookieKey(cookie)))).toBe(
      false,
    );
    await ensureServerSessionEnded(page);
    cleanupCompleted = true;
  } finally {
    if (!cleanupCompleted) {
      await attemptLogout(page).catch(() => null);
      await ensureServerSessionEnded(page);
    }
    expect(unexpectedMutations).toEqual([]);
  }
});
