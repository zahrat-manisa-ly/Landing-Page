import { useRef, useState } from 'react';
import {
  QueryClientProvider,
  useInfiniteQuery,
  useMutation,
  useQuery,
} from '@tanstack/react-query';
import { route, t } from '../../i18n/index.ts';
import { ApiError } from '../../lib/api/errors.ts';
import { getAuthContracts, getQueryClient } from '../../lib/api/auth/index.ts';
import {
  getNotificationsContracts,
  mergeNotificationPages,
  type CustomerNotification,
  type NotificationReadFilter,
} from '../../lib/api/notifications/index.ts';
import type { Locale } from '../../lib/domain/types.ts';

interface Props {
  locale: Locale;
  available: boolean;
}

function listErrorText(locale: Locale, error: unknown): string {
  if (!(error instanceof ApiError)) return t(locale, 'notificationsUnavailable');
  if (error.code === 'invalidResponse') return t(locale, 'notificationsInvalid');
  if (error.code === 'rateLimited') return t(locale, 'rateLimited');
  return t(locale, 'notificationsUnavailable');
}

function actionErrorText(locale: Locale, error: unknown): string {
  if (error instanceof ApiError && error.code === 'notFound')
    return t(locale, 'notificationNoLongerAvailable');
  if (error instanceof ApiError && error.code === 'rateLimited') return t(locale, 'rateLimited');
  if (error instanceof ApiError && error.status === 401)
    return t(locale, 'notificationsSessionExpired');
  return t(locale, 'notificationsActionFailed');
}

function signInHref(locale: Locale): string {
  const search = new URLSearchParams({ returnTo: route(locale, 'account/notifications') });
  return `${route(locale, 'auth/sign-in')}?${search}`;
}

function NotificationsNotice({
  locale,
  text,
  retry,
}: {
  locale: Locale;
  text: string;
  retry?: () => void;
}) {
  return (
    <div className="notifications-notice" role={retry ? 'alert' : 'status'}>
      <p>{text}</p>
      {retry && (
        <button className="btn btn-secondary" type="button" onClick={retry}>
          {t(locale, 'retry')}
        </button>
      )}
    </div>
  );
}

function NotificationRow({
  locale,
  item,
  actionPending,
  marking,
  deleting,
  onMarkRead,
  onDelete,
}: {
  locale: Locale;
  item: CustomerNotification;
  actionPending: boolean;
  marking: boolean;
  deleting: boolean;
  onMarkRead: () => void;
  onDelete: () => void;
}) {
  const actionDescription = item.body.length > 80 ? `${item.body.slice(0, 77)}...` : item.body;
  const markLabel = t(locale, marking ? 'notificationMarkingRead' : 'notificationMarkRead');
  const deleteLabel = t(locale, deleting ? 'notificationDeleting' : 'notificationDelete');
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(item.createdAt));
  return (
    <li className={`notification-row${item.isRead ? '' : ' notification-row-unread'}`}>
      <div className="notification-copy">
        <div className="notification-meta">
          <span className="notification-state">
            <span aria-hidden="true" />
            {t(locale, item.isRead ? 'notificationRead' : 'notificationUnread')}
          </span>
          <time dateTime={item.createdAt}>{date}</time>
        </div>
        <p dir="auto">{item.body}</p>
        {item.href && (
          <a className="notification-open" href={item.href}>
            {t(locale, 'notificationOpen')}
          </a>
        )}
      </div>
      <div className="notification-actions">
        {!item.isRead && (
          <button
            type="button"
            aria-label={`${markLabel}: ${actionDescription}`}
            disabled={actionPending}
            onClick={onMarkRead}
          >
            {markLabel}
          </button>
        )}
        <button
          className="notification-delete"
          type="button"
          aria-label={`${deleteLabel}: ${actionDescription}`}
          disabled={actionPending}
          onClick={onDelete}
        >
          {deleteLabel}
        </button>
      </div>
    </li>
  );
}

function NotificationsView({ locale, available }: Props) {
  const [filter, setFilter] = useState<NotificationReadFilter>('all');
  const [feedback, setFeedback] = useState<string | null>(null);
  const confirmDelete = useRef<HTMLDialogElement>(null);
  const session = useQuery(getAuthContracts().session());
  const authenticated = session.data?.kind === 'authenticated';
  const contracts = getNotificationsContracts();
  const notifications = useInfiniteQuery({
    ...contracts.list(filter, 20),
    enabled: available && authenticated,
    select: (data) => ({ ...data, merged: mergeNotificationPages(data.pages) }),
  });
  const markRead = useMutation(contracts.markRead());
  const markAllRead = useMutation(contracts.markAllRead());
  const deleteOne = useMutation(contracts.deleteOne());
  const deleteAll = useMutation(contracts.deleteAll());
  const actionPending =
    markRead.isPending || markAllRead.isPending || deleteOne.isPending || deleteAll.isPending;
  const actionError = markRead.error ?? markAllRead.error ?? deleteOne.error ?? deleteAll.error;

  function resetActions() {
    setFeedback(null);
    markRead.reset();
    markAllRead.reset();
    deleteOne.reset();
    deleteAll.reset();
  }

  function changeFilter(next: NotificationReadFilter) {
    resetActions();
    setFilter(next);
  }

  if (!available) return <NotificationsNotice locale={locale} text={t(locale, 'configuration')} />;
  if (session.isPending)
    return <NotificationsNotice locale={locale} text={t(locale, 'checkingNotifications')} />;
  if (session.isError)
    return (
      <NotificationsNotice
        locale={locale}
        text={listErrorText(locale, session.error)}
        retry={() => session.refetch()}
      />
    );
  if (session.data.kind === 'anonymous')
    return (
      <div className="notifications-sign-in">
        <h2>{t(locale, 'notificationsSignInTitle')}</h2>
        <p>{t(locale, 'notificationsSignInText')}</p>
        <a className="btn btn-primary" href={signInHref(locale)}>
          {t(locale, 'notificationsSignInAction')}
        </a>
      </div>
    );

  const filters = [
    ['all', 'notificationsFilterAll'],
    ['unread', 'notificationsFilterUnread'],
    ['read', 'notificationsFilterRead'],
  ] as const;
  if (notifications.isPending)
    return <NotificationsNotice locale={locale} text={t(locale, 'loadingNotifications')} />;
  if (notifications.isError && !notifications.data)
    return (
      <NotificationsNotice
        locale={locale}
        text={listErrorText(locale, notifications.error)}
        retry={() => notifications.refetch()}
      />
    );

  const list = notifications.data.merged;
  return (
    <section className="notifications-panel" aria-labelledby="notifications-list-title">
      <header className="notifications-toolbar">
        <div>
          <p className="eyebrow">{t(locale, 'notificationsListEyebrow')}</p>
          <h2 id="notifications-list-title">{t(locale, 'notificationsListTitle')}</h2>
        </div>
        <div className="notifications-primary-actions">
          <button
            className="btn btn-secondary"
            type="button"
            disabled={actionPending}
            onClick={() => {
              resetActions();
              markAllRead.mutate(undefined, {
                onSuccess: () => setFeedback(t(locale, 'notificationsAllMarkedRead')),
              });
            }}
          >
            {t(
              locale,
              markAllRead.isPending ? 'notificationsMarkingAllRead' : 'notificationsMarkAllRead',
            )}
          </button>
          <button
            className="btn btn-secondary notifications-delete-all"
            type="button"
            disabled={actionPending}
            onClick={() => confirmDelete.current?.showModal()}
          >
            {t(locale, 'notificationsDeleteAll')}
          </button>
        </div>
      </header>

      <div
        className="notifications-filters"
        role="group"
        aria-label={t(locale, 'notificationsFilterLabel')}
      >
        {filters.map(([value, label]) => (
          <button
            type="button"
            aria-pressed={filter === value}
            disabled={actionPending}
            onClick={() => changeFilter(value)}
            key={value}
          >
            {t(locale, label)}
          </button>
        ))}
      </div>

      <div className="notifications-feedback" aria-live="polite">
        {feedback && <p role="status">{feedback}</p>}
        {actionError != null && <p role="alert">{actionErrorText(locale, actionError)}</p>}
      </div>

      {list.items.length ? (
        <ul className="notifications-list">
          {list.items.map((item) => (
            <NotificationRow
              locale={locale}
              item={item}
              actionPending={actionPending}
              marking={markRead.isPending && markRead.variables === item.id}
              deleting={deleteOne.isPending && deleteOne.variables === item.id}
              onMarkRead={() => {
                resetActions();
                markRead.mutate(item.id, {
                  onSuccess: () => setFeedback(t(locale, 'notificationMarkedRead')),
                });
              }}
              onDelete={() => {
                resetActions();
                deleteOne.mutate(item.id, {
                  onSuccess: () => setFeedback(t(locale, 'notificationDeleted')),
                });
              }}
              key={item.id}
            />
          ))}
        </ul>
      ) : (
        <p className="notifications-empty">
          {t(
            locale,
            filter === 'all'
              ? 'notificationsEmptyAll'
              : filter === 'unread'
                ? 'notificationsEmptyUnread'
                : 'notificationsEmptyRead',
          )}
        </p>
      )}

      {notifications.hasNextPage && (
        <div className="notifications-pagination">
          {notifications.isFetchNextPageError && (
            <p role="alert">{t(locale, 'notificationsLoadMoreFailed')}</p>
          )}
          <button
            className="btn btn-secondary notifications-load-more"
            type="button"
            disabled={notifications.isFetchingNextPage || actionPending}
            onClick={() => notifications.fetchNextPage()}
          >
            {t(
              locale,
              notifications.isFetchingNextPage
                ? 'notificationsLoadingMore'
                : 'notificationsLoadMore',
            )}
          </button>
        </div>
      )}

      <dialog
        className="notifications-confirm"
        aria-labelledby="notifications-delete-all-title"
        ref={confirmDelete}
      >
        <p className="eyebrow">{t(locale, 'notificationsDeleteAllEyebrow')}</p>
        <h3 id="notifications-delete-all-title">{t(locale, 'notificationsDeleteAllTitle')}</h3>
        <p>{t(locale, 'notificationsDeleteAllText')}</p>
        {deleteAll.isError && <p role="alert">{actionErrorText(locale, deleteAll.error)}</p>}
        <div>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={deleteAll.isPending}
            onClick={() => confirmDelete.current?.close()}
          >
            {t(locale, 'cancel')}
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={deleteAll.isPending}
            onClick={() => {
              resetActions();
              deleteAll.mutate(undefined, {
                onSuccess: () => {
                  confirmDelete.current?.close();
                  setFeedback(t(locale, 'notificationsAllDeleted'));
                },
              });
            }}
          >
            {t(
              locale,
              deleteAll.isPending ? 'notificationsDeletingAll' : 'notificationsConfirmDeleteAll',
            )}
          </button>
        </div>
      </dialog>
    </section>
  );
}

export default function NotificationsApp(props: Props) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <NotificationsView {...props} />
    </QueryClientProvider>
  );
}
