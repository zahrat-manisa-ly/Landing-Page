import { expect, test } from '@playwright/test';
import { gotoApp } from './helpers';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=',
  'base64',
);

test('homepage renders public banners in priority order and supports navigation', async ({
  page,
}) => {
  await page.route('https://images.example.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: png }),
  );
  await page.route('**/__test_api/api/v1/banners', (route) =>
    route.fulfill({
      json: [
        {
          id: '018f0f8e-7f31-7cc8-8a2f-bf886a73d468',
          url: 'https://images.example.test/second.png',
          expires_in: 300,
          content_type: 'image/png',
          priority: 2,
        },
        {
          id: '018f0f8e-7f31-7cc8-8a2f-bf886a73d467',
          url: 'https://images.example.test/first.png',
          expires_in: 300,
          content_type: 'image/png',
          priority: 1,
        },
      ],
    }),
  );

  await gotoApp(page, '/en/');
  const carousel = page.getByRole('region', { name: 'Travel highlights' });
  await expect(carousel).toBeVisible();
  await expect(carousel.locator('img')).toHaveAttribute('src', /first\.png$/);
  await carousel.getByRole('button', { name: 'Next highlight' }).click();
  await expect(carousel.locator('img')).toHaveAttribute('src', /second\.png$/);
});

test('homepage remains usable when no banners are available', async ({ page }) => {
  await page.route('**/__test_api/api/v1/banners', (route) => route.fulfill({ json: [] }));
  await gotoApp(page, '/en/');
  await expect(page.getByRole('region', { name: 'Travel highlights' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /THE WORLD/ })).toBeVisible();
});
