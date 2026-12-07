import { isDateOnly } from '../../domain/search.ts';
import { ApiError } from '../errors.ts';
import type { TrustedBrowser } from './types.ts';

const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const SAFE_ID = /^[A-Za-z0-9._~:-]{1,256}$/;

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

function text(value: unknown, max: number, allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > max || (!allowEmpty && value.trim().length === 0))
    invalid();
  return value;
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

export function assertTrustedBrowserId(value: string): void {
  if (!SAFE_ID.test(value) || value === '.' || value === '..') throw new ApiError('configuration');
}

export function parseSecurityMessage(value: unknown): void {
  const result = record(value);
  exact(result, ['message']);
  text(result.message, 2000, true);
}

export function parseTrustedBrowsers(value: unknown): TrustedBrowser[] {
  if (!Array.isArray(value) || value.length > 200) invalid();
  const ids = new Set<string>();
  return value.map((candidate) => {
    const item = record(candidate);
    exact(item, ['id', 'label', 'created_at', 'last_used_at', 'expires_at', 'current']);
    const id = text(item.id, 256);
    if (
      !SAFE_ID.test(id) ||
      id === '.' ||
      id === '..' ||
      ids.has(id) ||
      typeof item.current !== 'boolean'
    )
      invalid();
    ids.add(id);
    return {
      id,
      label: text(item.label, 200, true),
      createdAt: dateTime(item.created_at),
      lastUsedAt: dateTime(item.last_used_at),
      expiresAt: dateTime(item.expires_at),
      current: item.current,
    };
  });
}
