import { queryOptions } from '@tanstack/react-query';
import type { BannersApi } from './client.ts';

export const bannerKeys = {
  all: ['banners'] as const,
};

export function createBannerContracts(api: BannersApi) {
  return {
    list: () =>
      queryOptions({
        queryKey: bannerKeys.all,
        queryFn: ({ signal }) => api.list(signal),
        staleTime: 0,
        gcTime: 0,
        retry: false,
      }),
  };
}
