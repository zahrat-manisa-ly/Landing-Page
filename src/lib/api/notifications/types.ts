import type { components } from '../generated/openapi.ts';

type Schemas = components['schemas'];

export type NotificationWire = Schemas['NotificationResponse'];
export type NotificationPageWire = Schemas['NotificationListResponse'];
export type NotificationReadFilter = Schemas['NotificationReadFilter'];

export interface CustomerNotification {
  id: string;
  type: string | null;
  body: string;
  href: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  items: CustomerNotification[];
  nextCursor: number | null;
  total: number;
  readCount: number;
}

export type NotificationList = NotificationPage;

export interface NotificationListOptions {
  size?: number;
  cursor?: number | null;
  filter?: NotificationReadFilter;
}
