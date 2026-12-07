import { getAuthenticatedTransport } from '../authenticated-runtime.ts';
import { createWalletApi } from './client.ts';
import { createWalletContracts } from './queries.ts';

let browserRuntime: ReturnType<typeof createWalletContracts> | undefined;

function createRuntime(): ReturnType<typeof createWalletContracts> {
  return createWalletContracts(
    createWalletApi({
      baseUrl: import.meta.env.PUBLIC_API_BASE_URL ?? '',
      transport: getAuthenticatedTransport(),
    }),
  );
}

export function getWalletContracts(): ReturnType<typeof createWalletContracts> {
  if (typeof window === 'undefined') return createRuntime();
  return (browserRuntime ??= createRuntime());
}
