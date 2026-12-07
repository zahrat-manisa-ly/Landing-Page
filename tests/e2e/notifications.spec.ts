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

const firstId = 'bb2da478-68f2-49fe-99a9-bac3394cbb32';
const secondId = 'ae90c46f-c817-451d-ae91-0c7c6063cb18';
const thirdId = '62256fd8-5df6-4593-a020-fd2a9b577b43';

function notification(
  id: string,
  body: string,
  options: { read?: boolean; url?: string | null; todo?: boolean } = {},
) {
  return {
    id,
    type: options.todo ? 'action' : null,
    body,
    url: options.url ?? null,
    data: {},
    is_read: options.read ?? false,
    read_at: options.read ? '2030-04-02T11:00:00Z' : null,
    created_at: '2030-04-02T10:30:00Z',
  };
}

interface MockOptions {
  malformedFirst?: boolean;
  failNextPageOnce?: boolean;
  markReadUnauthorized?: boolean;
}

async function mockNotifications(page: Page, options: MockOptions = {}) {
  let items = [
    notification(firstId, 'Your wallet balance has been updated.', {
      url: '/en/account/wallet/',
      todo: true,
    }),
    notification(secondId, 'Your profile update was accepted.', { read: true }),
    notification(thirdId, 'An external destination was rejected.', {
      url: 'https://evil.example/path',
    }),
  ];
  const filters: string[] = [];
  let listCalls = 0;
  let nextPageFailed = false;

  async function notificationsRoute(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;
    if (pathname.endsWith('/auth/refresh'))
      return route.fulfill({ json: { access_token: 'notification-token', token_type: 'bearer' } });
    if (pathname.endsWith('/auth/me')) return route.fulfill({ json: user });
    expect(request.headers().authorization).toBe('Bearer notification-token');

    if (request.method() === 'GET' && pathname.endsWith('/notifications/me')) {
      listCalls++;
      const filter = url.searchParams.get('read_status') ?? 'all';
      filters.push(filter);
      if (options.malformedFirst && listCalls === 1)
        return route.fulfill({
          json: {
            items: [{ ...items[0], id: 'invalid' }],
            next: null,
            total: 1,
            is_read_count: 0,
          },
        });
      const filtered = items.filter((item) => {
        if (filter === 'read') return item.is_read;
        if (filter === 'unread') return !item.is_read;
        return true;
      });
      const cursor = Number(url.searchParams.get('cursor') ?? 0);
      if (options.failNextPageOnce && cursor === 1 && !nextPageFailed) {
        nextPageFailed = true;
        return route.fulfill({ status: 503, json: { detail: 'temporary' } });
      }
      const pageItems = filtered.slice(cursor, cursor + 1);
      return route.fulfill({
        json: {
          items: pageItems,
          next: cursor + 1 < filtered.length ? cursor + 1 : null,
          total: filtered.length,
          is_read_count: filtered.filter((item) => item.is_read).length,
        },
      });
    }
    if (request.method() === 'PATCH' && pathname.endsWith('/notifications/me/read-all')) {
      const updated = items.filter((item) => !item.is_read).length;
      items = items.map((item) => ({
        ...item,
        is_read: true,
        read_at: item.read_at ?? '2030-04-02T11:30:00Z',
      }));
      return route.fulfill({ json: { updated } });
    }
    if (request.method() === 'PATCH' && pathname.endsWith('/read')) {
      if (options.markReadUnauthorized)
        return route.fulfill({ status: 401, json: { detail: 'expired' } });
      const id = pathname.split('/').at(-2);
      const item = items.find((candidate) => candidate.id === id)!;
      const updated = { ...item, is_read: true, read_at: '2030-04-02T11:30:00Z' };
      items = items.map((candidate) => (candidate.id === id ? updated : candidate));
      return route.fulfill({ json: updated });
    }
    if (request.method() === 'DELETE' && pathname.endsWith('/notifications/me')) {
      items = [];
      return route.fulfill({ status: 204 });
    }
    if (request.method() === 'DELETE') {
      const id = pathname.split('/').at(-1);
      items = items.filter((item) => item.id !== id);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, json: {} });
  }

  await page.route('**/__test_api/api/v1/**', notificationsRoute);
  return {
    filters: () => filters,
    listCalls: () => listCalls,
    items: () => items,
  };
}

test('anonymous notifications require sign-in without requesting private data', async ({
  page,
}) => {
  let notificationCalls = 0;
  await page.route('**/__test_api/api/v1/auth/refresh', (route) =>
    route.fulfill({ status: 401, json: { detail: 'anonymous' } }),
  );
  await page.route('**/__test_api/api/v1/notifications/**', (route) => {
    notificationCalls++;
    return route.fulfill({ status: 500, json: {} });
  });

  await gotoApp(page, '/en/account/notifications/');
  const signIn = page.getByRole('link', { name: 'Sign in securely' });
  await expect(signIn).toBeVisible();
  expect(
    new URL((await signIn.getAttribute('href'))!, 'http://local').searchParams.get('returnTo'),
  ).toBe('/en/account/notifications/');
  expect(notificationCalls).toBe(0);
});

test('notifications paginate, filter, mark read, and suppress unsafe links', async ({ page }) => {
  const backend = await mockNotifications(page);
  await gotoApp(page, '/en/account/notifications/');

  await expect(page.getByText('Your wallet balance has been updated.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open update' })).toHaveAttribute(
    'href',
    '/en/account/wallet/',
  );
  await page.getByRole('button', { name: 'Load earlier notifications' }).click();
  await expect(page.getByText('Your profile update was accepted.')).toBeVisible();
  await page.getByRole('button', { name: 'Load earlier notifications' }).click();
  await expect(page.getByText('An external destination was rejected.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open update' })).toHaveCount(1);

  await page
    .getByRole('button', { name: /^Mark as read:/ })
    .first()
    .click();
  await expect(page.getByText('Notification marked as read.')).toBeVisible();
  expect(backend.items().find((item) => item.id === firstId)?.is_read).toBe(true);

  await page.getByRole('button', { name: 'Unread', exact: true }).click();
  await expect(page.getByText('An external destination was rejected.')).toBeVisible();
  expect(backend.filters()).toContain('unread');
  await page
    .locator('.notification-row')
    .filter({ hasText: 'An external destination was rejected.' })
    .getByRole('button', { name: /^Delete:/ })
    .click();
  await expect(page.getByText('Notification deleted.')).toBeVisible();
  await expect(page.getByText('You have read every notification.')).toBeVisible();
  expect(backend.items().some((item) => item.id === thirdId)).toBe(false);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([1, 0]);
});

test('notification mutations mark all and require confirmation before deleting all', async ({
  page,
}) => {
  const backend = await mockNotifications(page);
  await gotoApp(page, '/en/account/notifications/');

  await page.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(page.getByText('All notifications marked as read.')).toBeVisible();
  expect(backend.items().every((item) => item.is_read)).toBe(true);

  await page.getByRole('button', { name: 'Delete all' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete every notification?' });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText('including items outside the current filter', { exact: false }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete all notifications' }).click();
  await expect(page.getByText('All notifications deleted.')).toBeVisible();
  await expect(page.getByText('You do not have any notifications yet.')).toBeVisible();
  expect(backend.items()).toHaveLength(0);
});

test('malformed notification data has an explicit recoverable error', async ({ page }) => {
  const backend = await mockNotifications(page, { malformedFirst: true });
  await gotoApp(page, '/en/account/notifications/');

  await expect(
    page.getByText('The notification response did not match the expected contract.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Your wallet balance has been updated.')).toBeVisible();
  expect(backend.listCalls()).toBe(2);
});

test('later-page failure preserves loaded notifications and can retry', async ({ page }) => {
  await mockNotifications(page, { failNextPageOnce: true });
  await gotoApp(page, '/en/account/notifications/');

  await expect(page.getByText('Your wallet balance has been updated.')).toBeVisible();
  await page.getByRole('button', { name: 'Load earlier notifications' }).click();
  await expect(
    page.getByText('Earlier notifications could not be loaded. Try again.'),
  ).toBeVisible();
  await expect(page.getByText('Your wallet balance has been updated.')).toBeVisible();
  await page.getByRole('button', { name: 'Load earlier notifications' }).click();
  await expect(page.getByText('Your profile update was accepted.')).toBeVisible();
});

test('terminal notification authorization failure clears private session state', async ({
  page,
}) => {
  await mockNotifications(page, { markReadUnauthorized: true });
  await gotoApp(page, '/en/account/notifications/');

  await page.getByRole('button', { name: /^Mark as read:/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Sign in to view your notifications' }),
  ).toBeVisible();
  await expect(
    page.locator('.desktop-session').getByRole('link', { name: 'Sign in' }),
  ).toBeVisible();
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

test('Arabic notifications remain RTL and overflow-free on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockNotifications(page);
  await gotoApp(page, '/ar/account/notifications/');

  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.notifications-panel')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
});
