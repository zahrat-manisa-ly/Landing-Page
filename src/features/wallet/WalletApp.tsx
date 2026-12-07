import { useState } from 'react';
import { QueryClientProvider, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { route, t } from '../../i18n/index.ts';
import { ApiError } from '../../lib/api/errors.ts';
import { getAuthContracts, getQueryClient } from '../../lib/api/auth/index.ts';
import {
  formatWalletMinor,
  getWalletContracts,
  mergeWalletHistoryPages,
  type WalletHistoryItem,
  type WalletSummary,
} from '../../lib/api/wallet/index.ts';
import type { Locale } from '../../lib/domain/types.ts';

interface Props {
  locale: Locale;
  available: boolean;
}

function errorText(locale: Locale, error: unknown): string {
  if (!(error instanceof ApiError)) return t(locale, 'walletUnavailable');
  if (error.code === 'invalidResponse') return t(locale, 'walletInvalid');
  if (error.code === 'rateLimited') return t(locale, 'rateLimited');
  return t(locale, 'walletUnavailable');
}

function signInHref(locale: Locale): string {
  const search = new URLSearchParams({ returnTo: route(locale, 'account/wallet') });
  return `${route(locale, 'auth/sign-in')}?${search}`;
}

function WalletNotice({
  locale,
  text,
  retry,
}: {
  locale: Locale;
  text: string;
  retry?: () => void;
}) {
  return (
    <div className="wallet-notice" role={retry ? 'alert' : 'status'}>
      <p>{text}</p>
      {retry && (
        <button className="btn btn-secondary" type="button" onClick={retry}>
          {t(locale, 'retry')}
        </button>
      )}
    </div>
  );
}

function HistoryRow({
  locale,
  item,
  wallet,
}: {
  locale: Locale;
  item: WalletHistoryItem;
  wallet: WalletSummary;
}) {
  const label = item.transactionKind ?? item.action ?? t(locale, 'walletActivity');
  const detail = item.withdrawalStatus ?? item.action;
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(item.createdAt));
  return (
    <li className="wallet-history-row">
      <div>
        <strong dir="auto">{label}</strong>
        <span>{date}</span>
        {detail && <small dir="auto">{detail}</small>}
      </div>
      <span className="wallet-history-amount" dir="ltr">
        {formatWalletMinor(item.bookChangeMinor, wallet.precision, locale)} {wallet.currency}
      </span>
    </li>
  );
}

function WalletView({ locale, available }: Props) {
  const [selectedWalletId, setSelectedWalletId] = useState<string | null>(null);
  const session = useQuery(getAuthContracts().session());
  const authenticated = session.data?.kind === 'authenticated';
  const wallets = useQuery({
    ...getWalletContracts().wallets(),
    enabled: available && authenticated,
  });
  const wallet =
    wallets.data?.find((candidate) => candidate.walletId === selectedWalletId) ?? wallets.data?.[0];
  const history = useInfiniteQuery({
    ...getWalletContracts().history(wallet?.walletId ?? null, 25),
    enabled: available && authenticated && wallet !== undefined,
    select: (data) => ({ ...data, merged: mergeWalletHistoryPages(data.pages) }),
  });

  if (!available) return <WalletNotice locale={locale} text={t(locale, 'configuration')} />;
  if (session.isPending) return <WalletNotice locale={locale} text={t(locale, 'checkingWallet')} />;
  if (session.isError)
    return (
      <WalletNotice
        locale={locale}
        text={errorText(locale, session.error)}
        retry={() => session.refetch()}
      />
    );
  if (session.data.kind === 'anonymous')
    return (
      <div className="wallet-sign-in">
        <h2>{t(locale, 'walletSignInTitle')}</h2>
        <p>{t(locale, 'walletSignInText')}</p>
        <a className="btn btn-primary" href={signInHref(locale)}>
          {t(locale, 'walletSignInAction')}
        </a>
      </div>
    );

  if (wallets.isPending) return <WalletNotice locale={locale} text={t(locale, 'loadingWallet')} />;
  if (wallets.isError) {
    return (
      <WalletNotice
        locale={locale}
        text={errorText(locale, wallets.error)}
        retry={() => wallets.refetch()}
      />
    );
  }
  if (!wallet) return <WalletNotice locale={locale} text={t(locale, 'walletNone')} />;
  if (history.isPending) return <WalletNotice locale={locale} text={t(locale, 'loadingWallet')} />;
  if (history.isError) {
    return (
      <WalletNotice
        locale={locale}
        text={errorText(locale, history.error)}
        retry={() => history.refetch()}
      />
    );
  }

  const activity = history.data.merged;
  const balances = [
    ['walletBookBalance', wallet.bookBalanceMinor],
    ['walletReservedBalance', wallet.reservedMinor],
    ['walletAvailableBalance', wallet.availableBalanceMinor],
  ] as const;

  return (
    <div className="wallet-dashboard">
      <section className="wallet-balance-panel" aria-labelledby="wallet-balance-title">
        {wallets.data.length > 1 && (
          <label className="wallet-selector">
            <span>{t(locale, 'walletSelect')}</span>
            <select
              value={wallet.walletId}
              onChange={(event) => setSelectedWalletId(event.target.value)}
            >
              {wallets.data.map((candidate) => (
                <option value={candidate.walletId} key={candidate.walletId}>
                  {candidate.currency} - {candidate.walletCode}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="wallet-balance-heading">
          <div>
            <p className="eyebrow">{t(locale, 'walletBalance')}</p>
            <h2 id="wallet-balance-title" dir="ltr">
              {formatWalletMinor(wallet.availableBalanceMinor, wallet.precision, locale)}{' '}
              <small>{wallet.currency}</small>
            </h2>
          </div>
          <span className="wallet-currency">{wallet.currency}</span>
        </div>
        <dl className="wallet-balance-grid">
          {balances.map(([label, value]) => (
            <div key={label}>
              <dt>{t(locale, label)}</dt>
              <dd dir="ltr">
                {formatWalletMinor(value, wallet.precision, locale)} {wallet.currency}
              </dd>
            </div>
          ))}
        </dl>
        <div className="wallet-code">
          <span>{t(locale, 'walletCode')}</span>
          <strong dir="ltr">{wallet.walletCode}</strong>
          <small>{t(locale, 'walletCodeHint')}</small>
        </div>
      </section>

      <section className="wallet-history" aria-labelledby="wallet-history-title">
        <header>
          <div>
            <p className="eyebrow">{t(locale, 'walletHistoryEyebrow')}</p>
            <h2 id="wallet-history-title">{t(locale, 'walletHistory')}</h2>
          </div>
          <p>{t(locale, 'walletHistoryIntro')}</p>
        </header>
        {activity.items.length ? (
          <ul>
            {activity.items.map((item) => (
              <HistoryRow locale={locale} item={item} wallet={wallet} key={item.journalId} />
            ))}
          </ul>
        ) : (
          <p className="wallet-empty">{t(locale, 'walletHistoryEmpty')}</p>
        )}
        {history.hasNextPage && (
          <button
            className="btn btn-secondary wallet-load-more"
            type="button"
            disabled={history.isFetchingNextPage}
            onClick={() => history.fetchNextPage()}
          >
            {t(locale, history.isFetchingNextPage ? 'walletLoadingMore' : 'walletLoadMore')}
          </button>
        )}
      </section>
    </div>
  );
}

export default function WalletApp(props: Props) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <WalletView {...props} />
    </QueryClientProvider>
  );
}
