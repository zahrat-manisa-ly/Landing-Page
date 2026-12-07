import {
  createAuthenticatedTransport,
  type AuthenticatedFetcher,
  type AuthenticatedTransport,
} from '../authenticated-transport.ts';
import { ApiError } from '../errors.ts';
import type { AccessTokenVault } from '../token-vault.ts';
import {
  assertNotificationId,
  parseNotificationCount,
  parseNotificationItem,
  parseNotificationPage,
} from './adapter.ts';
import type { NotificationListOptions, NotificationPage } from './types.ts';

export interface NotificationsApiOptions {
  baseUrl: string;
  fetcher?: AuthenticatedFetcher;
  vault?: AccessTokenVault;
  transport?: AuthenticatedTransport;
}

export interface NotificationsApi {
  list(options?: NotificationListOptions, signal?: AbortSignal): Promise<NotificationPage>;
  markRead(id: string, signal?: AbortSignal): Promise<void>;
  markAllRead(signal?: AbortSignal): Promise<number>;
  deleteOne(id: string, signal?: AbortSignal): Promise<void>;
  deleteAll(signal?: AbortSignal): Promise<void>;
}

const FILTERS = new Set(['all', 'read', 'unread']);

export function createNotificationsApi(options: NotificationsApiOptions): NotificationsApi {
  const transport =
    options.transport ??
    createAuthenticatedTransport({
      baseUrl: options.baseUrl,
      ...(options.fetcher ? { fetcher: options.fetcher } : {}),
      ...(options.vault ? { vault: options.vault } : {}),
    });
  const { client, bearer } = transport;

  return {
    async list(options = {}, signal) {
      if (
        options.size !== undefined &&
        (!Number.isSafeInteger(options.size) || options.size < 1 || options.size > 100)
      )
        throw new ApiError('configuration');
      if (
        options.cursor !== undefined &&
        options.cursor !== null &&
        !Number.isSafeInteger(options.cursor)
      )
        throw new ApiError('configuration');
      if (options.filter !== undefined && !FILTERS.has(options.filter))
        throw new ApiError('configuration');
      const value = await transport.protected((token) =>
        client.GET('/api/v1/notifications/me', {
          headers: bearer(token),
          params: {
            query: {
              ...(options.size === undefined ? {} : { size: options.size }),
              ...(options.cursor === undefined || options.cursor === null
                ? {}
                : { cursor: options.cursor }),
              ...(options.filter === undefined ? {} : { read_status: options.filter }),
            },
          },
          signal,
        }),
      );
      return parseNotificationPage(value);
    },
    async markRead(id, signal) {
      assertNotificationId(id);
      const value = await transport.protected((token) =>
        client.PATCH('/api/v1/notifications/me/{notification_id}/read', {
          headers: bearer(token),
          params: { path: { notification_id: id } },
          signal,
        }),
      );
      parseNotificationItem(value);
    },
    async markAllRead(signal) {
      const value = await transport.protected((token) =>
        client.PATCH('/api/v1/notifications/me/read-all', {
          headers: bearer(token),
          signal,
        }),
      );
      return parseNotificationCount(value, 'updated');
    },
    async deleteOne(id, signal) {
      assertNotificationId(id);
      await transport.protectedVoid((token) =>
        client.DELETE('/api/v1/notifications/me/{notification_id}', {
          headers: bearer(token),
          params: { path: { notification_id: id } },
          signal,
        }),
      );
    },
    async deleteAll(signal) {
      await transport.protectedVoid((token) =>
        client.DELETE('/api/v1/notifications/me', {
          headers: bearer(token),
          signal,
        }),
      );
    },
  };
}
