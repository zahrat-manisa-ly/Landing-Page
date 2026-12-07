import type { components } from '../generated/openapi.ts';

type Schemas = components['schemas'];

export type TrustedBrowserWire = Schemas['TrustedBrowserResponse'];
export type ChangePasswordWire = Schemas['ChangePasswordRequest'];

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface TrustedBrowser {
  id: string;
  label: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}
