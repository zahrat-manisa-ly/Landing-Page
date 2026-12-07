import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBanners } from '../../src/lib/api/banners/adapter.ts';
import { createBannersApi } from '../../src/lib/api/banners/client.ts';
import { ApiError } from '../../src/lib/api/errors.ts';

const firstId = '018f0f8e-7f31-7cc8-8a2f-bf886a73d467';
const secondId = '018f0f8e-7f31-7cc8-8a2f-bf886a73d468';

const banner = {
  id: firstId,
  url: 'https://images.example.test/highlight.webp?signature=public',
  expires_in: 300,
  content_type: 'image/webp',
  priority: 2,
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

test('public banners are sorted and strictly validated', () => {
  const parsed = parseBanners([
    banner,
    { ...banner, id: secondId, priority: 1, url: 'https://images.example.test/first.png' },
  ]);
  assert.deepEqual(
    parsed.map((item) => item.id),
    [secondId, firstId],
  );
  for (const value of [
    [{ ...banner, id: 'bad' }],
    [{ ...banner, url: 'http://images.example.test/banner.webp' }],
    [{ ...banner, content_type: 'image/svg+xml' }],
    [{ ...banner, expires_in: 0 }],
    [{ ...banner, extra: true }],
    [banner, banner],
  ])
    assert.throws(() => parseBanners(value), invalidResponse);
});

test('banner client omits credentials and uses the public endpoint', async () => {
  let requestSeen: Request | undefined;
  const api = createBannersApi({
    baseUrl: 'https://api.example.test',
    fetcher: async (request) => {
      requestSeen = request;
      return json([banner]);
    },
  });
  const result = await api.list();
  assert.equal(new URL(requestSeen!.url).pathname, '/api/v1/banners');
  assert.equal(requestSeen?.credentials, 'omit');
  assert.equal(requestSeen?.cache, 'no-store');
  assert.equal(result[0]?.contentType, 'image/webp');
});
