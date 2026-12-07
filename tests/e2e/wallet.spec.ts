import { expect, test, type Page } from '@playwright/test';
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

const summary = {
  currency_code: 'LYD',
  currency_precision: 2,
  book_balance_minor: '12345678',
  reserved_minor: '2500',
  available_balance_minor: '12343178',
  wallet_id: 'c37dba22-e99e-4b17-8843-f65d88e7945f',
  wallet_code: '123456789012',
};

const firstHistory = {
  currency_code: 'LYD',
  items: [
    {
      journal_id: 'bb2da478-68f2-49fe-99a9-bac3394cbb32',
      created_at: '2030-04-02T10:30:00Z',
      book_change_minor: '-1250',
      transaction_kind: 'order payment',
      withdrawal_id: null,
      action: null,
      withdrawal_status: null,
      reversal_of_id: null,
    },
  ],
  next_before_journal_id: '62256fd8-5df6-4593-a020-fd2a9b577b43',
};

const secondHistory = {
  currency_code: 'LYD',
  items: [
    {
      journal_id: 'ae90c46f-c817-451d-ae91-0c7c6063cb18',
      created_at: '2030-03-28T08:00:00Z',
      book_change_minor: '500000',
      transaction_kind: 'wallet credit',
      withdrawal_id: null,
      action: null,
      withdrawal_status: null,
      reversal_of_id: null,
    },
  ],
  next_before_journal_id: null,
};

async function mockWallet(page: Page, summaryResponse: () => unknown = () => summary) {
  let walletCalls = 0;
  await page.route('**/__test_api/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/auth/refresh'))
      return route.fulfill({ json: { access_token: 'wallet-token', token_type: 'bearer' } });
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: user });
    expect(route.request().headers().authorization).toBe('Bearer wallet-token');
    if (url.pathname.endsWith('/wallet/me/history')) {
      const cursor = url.searchParams.get('before_journal_id');
      return route.fulfill({ json: cursor ? secondHistory : firstHistory });
    }
    if (url.pathname.endsWith('/wallet/me/wallets')) {
      walletCalls++;
      return route.fulfill({ json: [summaryResponse()] });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  return { walletCalls: () => walletCalls };
}

test('anonymous wallet requires sign-in without requesting financial data', async ({ page }) => {
  let walletCalls = 0;
  await page.route('**/__test_api/api/v1/auth/refresh', (route) =>
    route.fulfill({ status: 401, json: { detail: 'anonymous' } }),
  );
  await page.route('**/__test_api/api/v1/wallet/**', (route) => {
    walletCalls++;
    return route.fulfill({ status: 500, json: {} });
  });

  await gotoApp(page, '/en/account/wallet/');
  const signIn = page.getByRole('link', { name: 'Sign in securely' });
  await expect(signIn).toBeVisible();
  expect(
    new URL((await signIn.getAttribute('href'))!, 'http://local').searchParams.get('returnTo'),
  ).toBe('/en/account/wallet/');
  expect(walletCalls).toBe(0);
});

test('authenticated wallet renders lossless balances and paginates history', async ({ page }) => {
  await mockWallet(page);
  await gotoApp(page, '/en/account/wallet/');

  await expect(page.getByRole('heading', { name: /123,431\.78/ })).toBeVisible();
  await expect(page.getByText('123,456.78 LYD')).toBeVisible();
  await expect(page.getByText('123456789012')).toBeVisible();
  await expect(page.getByText('-12.50 LYD')).toBeVisible();
  await page.getByRole('button', { name: 'Load earlier activity' }).click();
  await expect(page.getByText('5,000.00 LYD')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load earlier activity' })).toHaveCount(0);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([1, 0]);
});

test('customer can switch wallets with independent precision and history', async ({ page }) => {
  const usdWallet = {
    ...summary,
    wallet_id: 'ae90c46f-c817-451d-ae91-0c7c6063cb18',
    wallet_code: '987654321098',
    currency_code: 'USD',
    currency_precision: 3,
    available_balance_minor: '123456',
  };
  const historyWalletIds: Array<string | null> = [];
  await page.route('**/__test_api/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/auth/refresh'))
      return route.fulfill({ json: { access_token: 'wallet-token', token_type: 'bearer' } });
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: user });
    if (url.pathname.endsWith('/wallet/me/wallets'))
      return route.fulfill({ json: [summary, usdWallet] });
    if (url.pathname.endsWith('/wallet/me/history')) {
      historyWalletIds.push(url.searchParams.get('wallet_id'));
      return route.fulfill({
        json: {
          currency_code: url.searchParams.get('wallet_id') === usdWallet.wallet_id ? 'USD' : 'LYD',
          items: [],
          next_before_journal_id: null,
        },
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });

  await gotoApp(page, '/en/account/wallet/');
  await page.getByLabel('Choose a wallet').selectOption(usdWallet.wallet_id);
  await expect(page.getByRole('heading', { name: /123\.456 USD/ })).toBeVisible();
  await expect(page.getByText('987654321098', { exact: true })).toBeVisible();
  expect(historyWalletIds).toContain(usdWallet.wallet_id);
});

test('malformed wallet data has an explicit recoverable error', async ({ page }) => {
  let attempts = 0;
  const calls = await mockWallet(page, () => ({
    ...summary,
    currency_code: ++attempts === 1 ? 'usd' : 'LYD',
  }));
  await gotoApp(page, '/en/account/wallet/');

  await expect(
    page.getByText('The wallet response did not match the expected financial contract.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: /123,431\.78/ })).toBeVisible();
  expect(calls.walletCalls()).toBe(2);
});

test('Arabic wallet remains RTL and overflow-free on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockWallet(page);
  await gotoApp(page, '/ar/account/wallet/');

  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.wallet-dashboard')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
});
