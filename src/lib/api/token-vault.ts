export interface AccessTokenVault {
  get(): string | null;
  set(token: string): void;
  clear(): void;
  subscribe(listener: () => void): () => void;
}

export interface TokenStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AccessTokenVaultOptions {
  storage?: TokenStorage;
  storageKey?: string;
}

export const temporaryAccessTokenStorageKey = 'manisa.auth.access-token.temporary';

export function selectAccessTokenStorage(
  mode: string | undefined,
  storage: TokenStorage,
): TokenStorage | undefined {
  if (mode === 'local') return storage;
  try {
    storage.removeItem(temporaryAccessTokenStorageKey);
  } catch {
    // Cleanup is best-effort when the browser blocks its storage API.
  }
  return undefined;
}

export function browserAccessTokenStorage(mode: string | undefined): TokenStorage | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return selectAccessTokenStorage(mode, window.localStorage);
  } catch {
    return undefined;
  }
}

function validToken(token: string | null): token is string {
  return token !== null && token.length > 0 && token.length <= 32768;
}

function restoreToken(storage: TokenStorage | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    const token = storage.getItem(key);
    if (validToken(token)) return token;
    if (token !== null) storage.removeItem(key);
  } catch {
    // Storage may be unavailable; authentication still works in memory.
  }
  return null;
}

export function createAccessTokenVault(options: AccessTokenVaultOptions = {}): AccessTokenVault {
  const storageKey = options.storageKey ?? temporaryAccessTokenStorageKey;
  let accessToken = restoreToken(options.storage, storageKey);
  const listeners = new Set<() => void>();

  function notify(): void {
    for (const listener of listeners) listener();
  }

  return {
    get: () => accessToken,
    set(token) {
      if (!validToken(token)) throw new TypeError('Invalid access token');
      accessToken = token;
      try {
        options.storage?.setItem(storageKey, token);
      } catch {
        // Keep the active session in memory if persistence is unavailable.
      }
      notify();
    },
    clear() {
      try {
        options.storage?.removeItem(storageKey);
      } catch {
        // A blocked storage API must not prevent in-memory logout.
      }
      if (accessToken === null) return;
      accessToken = null;
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const accessTokenVault = createAccessTokenVault();
