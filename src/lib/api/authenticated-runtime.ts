import { createAuthenticatedTransport } from './authenticated-transport.ts';
import { browserAccessTokenStorage, createAccessTokenVault } from './token-vault.ts';

let browserTransport: ReturnType<typeof createAuthenticatedTransport> | undefined;

export function getAuthenticatedTransport(): ReturnType<typeof createAuthenticatedTransport> {
  const create = () => {
    const storage = browserAccessTokenStorage(import.meta.env.PUBLIC_AUTH_ACCESS_TOKEN_STORAGE);
    return createAuthenticatedTransport({
      baseUrl: import.meta.env.PUBLIC_API_BASE_URL ?? '',
      vault: createAccessTokenVault({ storage }),
    });
  };
  if (typeof window === 'undefined') return create();
  return (browserTransport ??= create());
}
