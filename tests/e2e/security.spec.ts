import { expect, test, type Page, type Route } from '@playwright/test';
import { gotoApp } from './helpers';

const user = {
  id: '2d61fca8-a1eb-4fe3-9868-02cfac61b5d7',
  username: null,
  occupation: null,
  employee_id: null,
  email: 'traveler@example.test',
  phone_number: null,
  first_name: 'Test',
  last_name: 'Traveler',
  created_at: '2030-01-01T00:00:00Z',
  updated_at: '2030-01-01T00:00:00Z',
  date_of_birth: null,
  image: null,
  account_type: 'customer',
  is_owner: false,
  is_blocked: false,
  roles: [],
  permissions: [],
};

const currentId = '5b997753-938d-4c94-aec6-f34a23af11e1';
const otherId = 'f929d739-4c8a-4381-a17c-ce52a6523159';

function trustedBrowser(id: string, label: string, current = false) {
  return {
    id,
    label,
    created_at: '2030-01-02T03:04:05Z',
    last_used_at: '2030-02-03T04:05:06Z',
    expires_at: '2030-03-04T05:06:07Z',
    current,
  };
}

interface MockOptions {
  malformedFirst?: boolean;
  logoutFailures?: number;
  passwordStatus?: number;
  sessionStatus?: number;
  delayRevokeAll?: boolean;
}

async function mockSecurity(page: Page, options: MockOptions = {}) {
  let browsers = [
    trustedBrowser(currentId, 'Personal laptop', true),
    trustedBrowser(otherId, 'Office browser'),
  ];
  let listCalls = 0;
  let passwordCalls = 0;
  let logoutCalls = 0;
  let logoutFailures = options.logoutFailures ?? 0;
  let passwordBody: unknown;
  let releaseRevokeAll: (() => void) | undefined;
  const revokeAllGate = new Promise<void>((resolve) => {
    releaseRevokeAll = resolve;
  });

  async function securityRoute(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;
    if (pathname.endsWith('/auth/refresh'))
      return route.fulfill({ json: { access_token: 'security-token', token_type: 'bearer' } });
    if (pathname.endsWith('/auth/me/trusted-browsers')) {
      expect(request.headers().authorization).toBe('Bearer security-token');
      if (request.method() === 'GET') {
        listCalls++;
        if (options.malformedFirst && listCalls === 1)
          return route.fulfill({ json: [{ ...browsers[0], created_at: 'not-a-date' }] });
        return route.fulfill({ json: browsers });
      }
      if (options.delayRevokeAll) await revokeAllGate;
      browsers = [];
      return route.fulfill({ status: 204 });
    }
    if (pathname.includes('/auth/me/trusted-browsers/')) {
      expect(request.headers().authorization).toBe('Bearer security-token');
      const id = pathname.split('/').at(-1);
      browsers = browsers.filter((browser) => browser.id !== id);
      return route.fulfill({ status: 204 });
    }
    if (pathname.endsWith('/auth/me/change-password')) {
      expect(request.headers().authorization).toBe('Bearer security-token');
      passwordCalls++;
      passwordBody = request.postDataJSON();
      if (options.passwordStatus)
        return route.fulfill({ status: options.passwordStatus, json: { detail: 'rejected' } });
      return route.fulfill({ json: { message: 'Password changed' } });
    }
    if (pathname.endsWith('/auth/logout')) {
      logoutCalls++;
      expect(url.searchParams.get('all')).toBe('true');
      if (logoutFailures > 0) {
        logoutFailures--;
        return route.fulfill({ status: 503, json: { detail: 'temporary' } });
      }
      return route.fulfill({ json: { message: 'Signed out' } });
    }
    if (pathname.endsWith('/auth/me'))
      return options.sessionStatus
        ? route.fulfill({ status: options.sessionStatus, json: { detail: 'forbidden' } })
        : route.fulfill({ json: user });
    return route.fulfill({ status: 404, json: {} });
  }

  await page.route('**/__test_api/api/v1/**', securityRoute);
  return {
    browsers: () => browsers,
    listCalls: () => listCalls,
    passwordCalls: () => passwordCalls,
    passwordBody: () => passwordBody,
    logoutCalls: () => logoutCalls,
    releaseRevokeAll: () => releaseRevokeAll?.(),
  };
}

test('anonymous security requires sign-in without requesting private settings', async ({
  page,
}) => {
  let securityCalls = 0;
  await page.route('**/__test_api/api/v1/auth/refresh', (route) =>
    route.fulfill({ status: 401, json: { detail: 'anonymous' } }),
  );
  await page.route('**/__test_api/api/v1/auth/me/**', (route) => {
    securityCalls++;
    return route.fulfill({ status: 500, json: {} });
  });

  await gotoApp(page, '/en/account/security/');
  await expect(
    page.getByRole('heading', { name: 'Sign in to manage account security' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in securely' })).toHaveAttribute(
    'href',
    /returnTo=%2Fen%2Faccount%2Fsecurity%2F/,
  );
  expect(securityCalls).toBe(0);
});

test('trusted browsers render declared metadata and one can be removed', async ({ page }) => {
  const state = await mockSecurity(page);
  await gotoApp(page, '/en/account/security/');

  await expect(page.getByText('Personal laptop')).toBeVisible();
  await expect(page.getByText('This browser')).toBeVisible();
  await expect(page.getByText('Office browser')).toBeVisible();
  await page.getByRole('button', { name: 'Remove trust: Office browser' }).click();
  await expect(page.getByText('Trusted browser removed.')).toBeVisible();
  await expect(page.getByText('Office browser')).toHaveCount(0);
  expect(state.browsers().map((browser) => browser.id)).toEqual([currentId]);
  expect(state.listCalls()).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([1, 0]);
});

test('session permission denial remains distinct from an anonymous session', async ({ page }) => {
  await mockSecurity(page, { sessionStatus: 403 });
  await gotoApp(page, '/en/account/security/');

  await expect(
    page.getByText('You do not have permission to change these security settings.'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Sign in to manage account security' }),
  ).toHaveCount(0);
});

test('removing every trusted browser requires explicit confirmation', async ({ page }) => {
  const state = await mockSecurity(page);
  await gotoApp(page, '/en/account/security/');

  await page.getByRole('button', { name: 'Remove all', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove trust from every browser?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(state.browsers()).toHaveLength(2);
  await page.getByRole('button', { name: 'Remove all', exact: true }).click();
  await dialog.getByRole('button', { name: 'Remove all trusted browsers' }).click();
  await expect(page.getByText('All trusted browsers removed.')).toBeVisible();
  await expect(page.getByText('No trusted browsers are currently registered.')).toBeVisible();
  expect(state.browsers()).toHaveLength(0);
});

test('remove-all dialog cannot be dismissed while revocation is pending', async ({ page }) => {
  const state = await mockSecurity(page, { delayRevokeAll: true });
  await gotoApp(page, '/en/account/security/');
  await page.getByRole('button', { name: 'Remove all', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove trust from every browser?' });
  await dialog.getByRole('button', { name: 'Remove all trusted browsers' }).click();
  await expect(dialog.getByRole('button', { name: 'Removing all...' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  state.releaseRevokeAll();
  await expect(dialog).not.toBeVisible();
});

test('password validation stays local and a successful change signs out all sessions', async ({
  page,
}) => {
  const state = await mockSecurity(page);
  await gotoApp(page, '/en/account/security/');

  await page.getByLabel('Current password').fill('old-password');
  await page.getByLabel('New password', { exact: true }).fill('short');
  await page.getByLabel('Confirm new password').fill('different');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Enter a new password of at least 8 characters.')).toBeVisible();
  expect(state.passwordCalls()).toBe(0);

  await page.getByLabel('New password', { exact: true }).fill('new-password');
  await page.getByLabel('Confirm new password').fill('new-password');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(
    page.getByRole('heading', { name: 'Your password has been changed.' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in again' })).toBeVisible();
  expect(state.passwordBody()).toEqual({
    current_password: 'old-password',
    new_password: 'new-password',
    confirm_password: 'new-password',
  });
  expect(state.logoutCalls()).toBe(1);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  expect(page.url()).not.toContain('password');
});

test('password-change completion warns and can retry when global sign-out fails', async ({
  page,
}) => {
  const state = await mockSecurity(page, { logoutFailures: 1 });
  await gotoApp(page, '/en/account/security/');
  await page.getByLabel('Current password').fill('old-password');
  await page.getByLabel('New password', { exact: true }).fill('new-password');
  await page.getByLabel('Confirm new password').fill('new-password');
  await page.getByRole('button', { name: 'Change password' }).click();

  await expect(page.getByText(/sign-out could not be confirmed/i)).toBeVisible();
  await page.getByRole('button', { name: 'Retry sign-out' }).click();
  await expect(page.getByText('Sign in again using your new password.')).toBeVisible();
  expect(state.logoutCalls()).toBe(2);
});

test('failed password change clears fields and exposes only sanitized copy', async ({ page }) => {
  const state = await mockSecurity(page, { passwordStatus: 422 });
  await gotoApp(page, '/en/account/security/');
  await page.getByLabel('Current password').fill('old-password');
  await page.getByLabel('New password', { exact: true }).fill('new-password');
  await page.getByLabel('Confirm new password').fill('new-password');
  await page.getByRole('button', { name: 'Change password' }).click();

  await expect(page.getByText(/current password could not be verified/i)).toBeVisible();
  await expect(page.getByLabel('Current password')).toHaveValue('');
  await expect(page.getByLabel('New password', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Confirm new password')).toHaveValue('');
  expect(state.passwordCalls()).toBe(1);
  expect(
    await page.evaluate(() => `${location.href}${JSON.stringify(localStorage)}`),
  ).not.toContain('new-password');
});

test('malformed trusted-browser data has an explicit recoverable error', async ({ page }) => {
  const state = await mockSecurity(page, { malformedFirst: true });
  await gotoApp(page, '/en/account/security/');

  await expect(
    page.getByText('The security response did not match the expected contract.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Personal laptop')).toBeVisible();
  expect(state.listCalls()).toBe(2);
});

test('Arabic security remains RTL and overflow-free on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockSecurity(page);
  await gotoApp(page, '/ar/account/security/');

  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByText('Personal laptop')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
