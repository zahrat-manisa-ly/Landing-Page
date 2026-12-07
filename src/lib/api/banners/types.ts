import type { components } from '../generated/openapi.ts';

type Schemas = components['schemas'];

export type BannerWire = Schemas['BannerImageResponse'];

export interface Banner {
  id: string;
  url: string;
  contentType: string;
  expiresIn: number;
  priority: number;
}
