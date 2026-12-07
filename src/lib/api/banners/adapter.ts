import { ApiError } from '../errors.ts';
import type { Banner } from './types.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTENT_TYPES = new Set(['image/avif', 'image/gif', 'image/jpeg', 'image/png', 'image/webp']);

function invalid(): never {
  throw new ApiError('invalidResponse');
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function imageUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4096) invalid();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    invalid();
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) ||
    url.username ||
    url.password
  )
    invalid();
  return url.href;
}

export function parseBanners(value: unknown): Banner[] {
  if (!Array.isArray(value) || value.length > 100) invalid();
  const ids = new Set<string>();
  const banners = value.map((candidate) => {
    const item = record(candidate);
    if (
      Object.keys(item).some(
        (key) => !['id', 'url', 'content_type', 'expires_in', 'priority'].includes(key),
      ) ||
      typeof item.id !== 'string' ||
      !UUID.test(item.id) ||
      ids.has(item.id) ||
      typeof item.content_type !== 'string' ||
      !CONTENT_TYPES.has(item.content_type) ||
      !Number.isSafeInteger(item.expires_in) ||
      (item.expires_in as number) < 1 ||
      !Number.isSafeInteger(item.priority) ||
      (item.priority as number) < 1
    )
      invalid();
    ids.add(item.id);
    return {
      id: item.id,
      url: imageUrl(item.url),
      contentType: item.content_type,
      expiresIn: item.expires_in as number,
      priority: item.priority as number,
    };
  });
  return banners.sort(
    (left, right) => left.priority - right.priority || left.id.localeCompare(right.id),
  );
}
