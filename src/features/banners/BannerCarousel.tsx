import { useState } from 'react';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { t } from '../../i18n/index.ts';
import { getQueryClient } from '../../lib/api/auth/index.ts';
import { getBannerContracts } from '../../lib/api/banners/index.ts';
import type { Locale } from '../../lib/domain/types.ts';

interface Props {
  locale: Locale;
  available: boolean;
}

function BannerView({ locale, available }: Props) {
  const [index, setIndex] = useState(0);
  const banners = useQuery({ ...getBannerContracts().list(), enabled: available });
  if (!available || banners.isPending || banners.isError || !banners.data.length) return null;
  const activeIndex = index % banners.data.length;
  const banner = banners.data[activeIndex]!;
  return (
    <section className="home-banners" aria-label={t(locale, 'bannersLabel')}>
      <img src={banner.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
      {banners.data.length > 1 && (
        <div className="home-banner-controls">
          <button
            type="button"
            aria-label={t(locale, 'bannerPrevious')}
            onClick={() =>
              setIndex((current) => (current - 1 + banners.data.length) % banners.data.length)
            }
          >
            <span aria-hidden="true">{locale === 'ar' ? '\u2192' : '\u2190'}</span>
          </button>
          <span aria-live="polite">
            {activeIndex + 1} / {banners.data.length}
          </span>
          <button
            type="button"
            aria-label={t(locale, 'bannerNext')}
            onClick={() => setIndex((current) => (current + 1) % banners.data.length)}
          >
            <span aria-hidden="true">{locale === 'ar' ? '\u2190' : '\u2192'}</span>
          </button>
        </div>
      )}
    </section>
  );
}

export default function BannerCarousel(props: Props) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <BannerView {...props} />
    </QueryClientProvider>
  );
}
