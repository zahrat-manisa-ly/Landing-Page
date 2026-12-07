import {
  createAuthenticatedTransport,
  type AuthenticatedFetcher,
  type AuthenticatedTransport,
} from '../authenticated-transport.ts';
import { ApiError } from '../errors.ts';
import type { AccessTokenVault } from '../token-vault.ts';
import { assertTrustedBrowserId, parseSecurityMessage, parseTrustedBrowsers } from './adapter.ts';
import type { ChangePasswordInput, TrustedBrowser } from './types.ts';

export interface SecurityApiOptions {
  baseUrl: string;
  fetcher?: AuthenticatedFetcher;
  vault?: AccessTokenVault;
  transport?: AuthenticatedTransport;
}

export interface SecurityApi {
  changePassword(input: ChangePasswordInput, signal?: AbortSignal): Promise<void>;
  trustedBrowsers(signal?: AbortSignal): Promise<TrustedBrowser[]>;
  revokeTrustedBrowser(id: string, signal?: AbortSignal): Promise<void>;
  revokeAllTrustedBrowsers(signal?: AbortSignal): Promise<void>;
}

function assertPasswordInput(input: ChangePasswordInput): void {
  if (
    input.currentPassword.length < 1 ||
    input.currentPassword.length > 256 ||
    input.newPassword.length < 8 ||
    input.newPassword.length > 256 ||
    input.confirmPassword !== input.newPassword
  )
    throw new ApiError('configuration');
}

export function createSecurityApi(options: SecurityApiOptions): SecurityApi {
  const transport =
    options.transport ??
    createAuthenticatedTransport({
      baseUrl: options.baseUrl,
      ...(options.fetcher ? { fetcher: options.fetcher } : {}),
      ...(options.vault ? { vault: options.vault } : {}),
    });
  const { client, bearer } = transport;

  return {
    async changePassword(input, signal) {
      assertPasswordInput(input);
      const value = await transport.protected((token) =>
        client.POST('/api/v1/auth/me/change-password', {
          body: {
            current_password: input.currentPassword,
            new_password: input.newPassword,
            confirm_password: input.confirmPassword,
          },
          headers: bearer(token),
          signal,
        }),
      );
      parseSecurityMessage(value);
    },
    async trustedBrowsers(signal) {
      const value = await transport.protected((token) =>
        client.GET('/api/v1/auth/me/trusted-browsers', {
          headers: bearer(token),
          signal,
        }),
      );
      return parseTrustedBrowsers(value);
    },
    async revokeTrustedBrowser(id, signal) {
      assertTrustedBrowserId(id);
      await transport.protectedVoid((token) =>
        client.DELETE('/api/v1/auth/me/trusted-browsers/{browser_id}', {
          params: { path: { browser_id: id } },
          headers: bearer(token),
          signal,
        }),
      );
    },
    async revokeAllTrustedBrowsers(signal) {
      await transport.protectedVoid((token) =>
        client.DELETE('/api/v1/auth/me/trusted-browsers', {
          headers: bearer(token),
          signal,
        }),
      );
    },
  };
}
