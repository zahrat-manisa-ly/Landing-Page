import { ApiError } from '../errors.ts';
import { isDateOnly } from '../../domain/search.ts';
import type { CustomerNotification, NotificationList, NotificationPage } from './types.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

function invalid(): never {
  throw new ApiError('invalidResponse');
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function exact(item: Record<string, unknown>, keys: readonly string[]): void {
  if (Object.keys(item).some((key) => !keys.includes(key))) invalid();
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) invalid();
  return value;
}

function uuid(value: unknown): string {
  const result = text(value, 36);
  if (!UUID.test(result)) invalid();
  return result;
}

function dateTime(value: unknown): string {
  const result = text(value, 64);
  if (
    !DATE_TIME.test(result) ||
    !isDateOnly(result.slice(0, 10)) ||
    !Number.isFinite(Date.parse(result))
  )
    invalid();
  return result;
}

function nullableDateTime(value: unknown): string | null {
  return value === null || value === undefined ? null : dateTime(value);
}

function nullableText(value: unknown, max: number): string | null {
  return value === null || value === undefined ? null : text(value, max);
}

function boolean(value: unknown, fallback = false): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') invalid();
  return value;
}

function safeInteger(value: unknown, nonnegative = false): number {
  if (!Number.isSafeInteger(value) || (nonnegative && (value as number) < 0)) invalid();
  return value as number;
}

function nullableCursor(value: unknown): number | null {
  return value === null || value === undefined ? null : safeInteger(value);
}

export function safeNotificationHref(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') invalid();
  if (
    value.length === 0 ||
    value.length > 2048 ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    return null;
  try {
    const parsed = new URL(value, 'https://frontend.invalid');
    if (parsed.origin !== 'https://frontend.invalid') return null;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

function parseNotification(value: unknown, model = false): CustomerNotification {
  const item = record(value);
  const keys = model
    ? ['id', 'type', 'body', 'href', 'isRead', 'readAt', 'createdAt']
    : ['id', 'type', 'body', 'url', 'data', 'is_read', 'read_at', 'created_at'];
  exact(item, keys);
  if (!model) {
    if (item.data !== undefined) record(item.data);
  }
  const get = (wire: string, ui: string) => item[model ? ui : wire];
  const href = model ? get('url', 'href') : safeNotificationHref(item.url);
  if (href !== null && typeof href !== 'string') invalid();
  return {
    id: uuid(item.id),
    type: nullableText(item.type, 200),
    body: text(item.body, 5000),
    href,
    isRead: boolean(get('is_read', 'isRead')),
    readAt: nullableDateTime(get('read_at', 'readAt')),
    createdAt: dateTime(get('created_at', 'createdAt')),
  };
}

export function parseNotificationItem(value: unknown): CustomerNotification {
  return parseNotification(value);
}

export function parseNotificationPage(value: unknown): NotificationPage {
  const page = record(value);
  exact(page, ['items', 'next', 'total', 'is_read_count']);
  if (!Array.isArray(page.items) || page.items.length > 500) invalid();
  return {
    items: page.items.map((item) => parseNotification(item)),
    nextCursor: nullableCursor(page.next),
    total: safeInteger(page.total, true),
    readCount: safeInteger(page.is_read_count, true),
  };
}

function parseModelPage(value: unknown): NotificationPage {
  const page = record(value);
  exact(page, ['items', 'nextCursor', 'total', 'readCount']);
  if (!Array.isArray(page.items) || page.items.length > 500) invalid();
  return {
    items: page.items.map((item) => parseNotification(item, true)),
    nextCursor: nullableCursor(page.nextCursor),
    total: safeInteger(page.total, true),
    readCount: safeInteger(page.readCount, true),
  };
}

export function mergeNotificationPages(pages: readonly NotificationPage[]): NotificationList {
  if (pages.length === 0) invalid();
  const parsed = pages.map(parseModelPage);
  const ids = new Set<string>();
  const cursors = new Set<number>();
  const items: CustomerNotification[] = [];
  for (const page of parsed) {
    if (page.nextCursor !== null) {
      if (cursors.has(page.nextCursor)) invalid();
      cursors.add(page.nextCursor);
    }
    for (const item of page.items) {
      if (ids.has(item.id)) continue;
      ids.add(item.id);
      items.push(item);
    }
  }
  const last = parsed.at(-1)!;
  return {
    items,
    nextCursor: last.nextCursor,
    total: last.total,
    readCount: last.readCount,
  };
}

export function parseNotificationCount(value: unknown, key: 'updated'): number {
  const result = record(value);
  exact(result, [key]);
  return safeInteger(result[key], true);
}

export function assertNotificationId(value: string): void {
  uuid(value);
}
