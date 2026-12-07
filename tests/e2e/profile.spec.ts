import { expect, test, type Page } from '@playwright/test';
import { gotoApp } from './helpers';

const accessTokenKey = 'manisa.auth.access-token.temporary';
const initialUser = {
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

async function mockProfile(page: Page, patchStatus = 200) {
  let user = { ...initialUser };
  let patches = 0;
  const bodies: unknown[] = [];
  await page.route('**/__test_api/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/auth/refresh'))
      return route.fulfill({ json: { access_token: 'profile-token', token_type: 'bearer' } });
    expect(request.headers().authorization).toBe('Bearer profile-token');
    if (path.endsWith('/users/c/me')) {
      patches++;
      const body = request.postDataJSON() as { first_name?: string; last_name?: string };
      bodies.push(body);
      if (patchStatus !== 200) return route.fulfill({ status: patchStatus, json: { detail: [] } });
      user = {
        ...user,
        ...body,
        updated_at: '2030-01-02T00:00:00Z',
      };
      await new Promise((resolve) => setTimeout(resolve, 50));
      return route.fulfill({ json: user });
    }
    if (path.endsWith('/auth/me')) return route.fulfill({ json: user });
    return route.fulfill({ status: 404, json: {} });
  });
  return { patches: () => patches, bodies };
}

test('anonymous profile requires sign-in without sending an update', async ({ page }) => {
  let patches = 0;
  await page.route('**/__test_api/api/v1/auth/refresh', (route) =>
    route.fulfill({ status: 401, json: { detail: 'anonymous' } }),
  );
  await page.route('**/__test_api/api/v1/users/c/me', (route) => {
    patches++;
    return route.fulfill({ status: 500, json: {} });
  });

  await gotoApp(page, '/en/account/profile/');
  const signIn = page.getByRole('link', { name: 'Sign in securely' });
  await expect(signIn).toBeVisible();
  expect(
    new URL((await signIn.getAttribute('href'))!, 'http://local').searchParams.get('returnTo'),
  ).toBe('/en/account/profile/');
  expect(patches).toBe(0);
});

test('profile update refetches the session, updates the header, and survives reload', async ({
  page,
}) => {
  const calls = await mockProfile(page);
  await gotoApp(page, '/en/account/profile/');

  const firstName = page.getByLabel('First name');
  const save = page.getByRole('button', { name: 'Save changes' });
  await expect(firstName).toHaveValue('Test');
  await expect(save).toBeDisabled();
  await firstName.fill('  Updated  ');
  await page.locator('.profile-editor form').evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });

  await expect(page.getByText('Your profile has been updated.')).toBeVisible();
  await expect(page.locator('.account-menu summary')).toHaveAttribute(
    'aria-label',
    'Account: Updated Traveler',
  );
  expect(calls.patches()).toBe(1);
  expect(calls.bodies).toEqual([{ first_name: 'Updated' }]);
  expect(page.url()).not.toContain('Updated');
  expect(
    await page.evaluate(
      (key) => ({
        keys: Object.keys(localStorage),
        sessionLength: sessionStorage.length,
        containsProfile: JSON.stringify(localStorage).includes('Updated'),
        hasToken: localStorage.getItem(key) !== null,
      }),
      accessTokenKey,
    ),
  ).toEqual({ keys: [accessTokenKey], sessionLength: 0, containsProfile: false, hasToken: true });

  await page.reload();
  await expect(firstName).toHaveValue('Updated');
  await expect(page.locator('.account-menu summary')).toHaveAttribute(
    'aria-label',
    'Account: Updated Traveler',
  );
});

test('profile validates names before requesting the backend', async ({ page }) => {
  const calls = await mockProfile(page);
  await gotoApp(page, '/en/account/profile/');
  const firstName = page.getByLabel('First name');
  await firstName.fill('   ');
  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByText('Enter a name before continuing.')).toBeVisible();
  await expect(firstName).toBeFocused();
  expect(calls.patches()).toBe(0);
});

test('backend profile validation is sanitized and preserves entered values', async ({ page }) => {
  const calls = await mockProfile(page, 422);
  await gotoApp(page, '/en/account/profile/');
  const firstName = page.getByLabel('First name');
  await firstName.fill('Rejected');
  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByText(/could not be accepted/)).toBeVisible();
  await expect(firstName).toHaveValue('Rejected');
  await expect(page.getByText('detail', { exact: true })).toHaveCount(0);
  expect(calls.patches()).toBe(1);
});

test('Arabic profile remains RTL and overflow-free on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockProfile(page);
  await gotoApp(page, '/ar/account/profile/');

  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.profile-grid')).toBeVisible();
  await expect(
    page.getByLabel('\u0627\u0644\u0627\u0633\u0645 \u0627\u0644\u0623\u0648\u0644'),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
});
