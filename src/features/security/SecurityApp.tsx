import { useRef, useState } from 'react';
import { QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { route, t, type TranslationKey } from '../../i18n/index.ts';
import { ApiError } from '../../lib/api/errors.ts';
import { getAuthContracts, getQueryClient } from '../../lib/api/auth/index.ts';
import {
  getSecurityContracts,
  type ChangePasswordInput,
  type TrustedBrowser,
} from '../../lib/api/security/index.ts';
import type { Locale } from '../../lib/domain/types.ts';
import { validPassword } from '../auth/validation.ts';

interface Props {
  locale: Locale;
  available: boolean;
}

type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword';
type PasswordErrors = Partial<Record<PasswordField, TranslationKey>>;

function signInHref(locale: Locale): string {
  const search = new URLSearchParams({ returnTo: route(locale, 'account/security') });
  return `${route(locale, 'auth/sign-in')}?${search}`;
}

function listErrorText(locale: Locale, error: unknown): string {
  if (!(error instanceof ApiError)) return t(locale, 'securityUnavailable');
  if (error.code === 'invalidResponse') return t(locale, 'securityInvalid');
  if (error.code === 'rateLimited') return t(locale, 'rateLimited');
  if (error.status === 401) return t(locale, 'securitySessionExpired');
  if (error.status === 403) return t(locale, 'securityForbidden');
  return t(locale, 'securityUnavailable');
}

function actionErrorText(locale: Locale, error: unknown, password = false): string {
  if (!(error instanceof ApiError)) return t(locale, 'securityActionFailed');
  if (error.status === 422 && password) return t(locale, 'securityPasswordRejected');
  if (error.code === 'notFound') return t(locale, 'securityBrowserNoLongerAvailable');
  if (error.code === 'rateLimited') return t(locale, 'rateLimited');
  if (error.status === 401) return t(locale, 'securitySessionExpired');
  if (error.status === 403) return t(locale, 'securityForbidden');
  return t(locale, 'securityActionFailed');
}

function SecurityNotice({
  locale,
  text,
  retry,
}: {
  locale: Locale;
  text: string;
  retry?: () => void;
}) {
  return (
    <div className="security-notice" role={retry ? 'alert' : 'status'}>
      <p>{text}</p>
      {retry && (
        <button className="btn btn-secondary" type="button" onClick={retry}>
          {t(locale, 'retry')}
        </button>
      )}
    </div>
  );
}

function PasswordPanel({ locale, changed }: { locale: Locale; changed: () => void }) {
  const mutation = useMutation(getSecurityContracts().changePassword());
  const form = useRef<HTMLFormElement>(null);
  const submitting = useRef(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  function update(field: PasswordField, value: string) {
    if (field === 'currentPassword') setCurrentPassword(value);
    else if (field === 'newPassword') setNewPassword(value);
    else setConfirmPassword(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
    setSubmitError(null);
    mutation.reset();
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const next: PasswordErrors = {};
    if (!currentPassword) next.currentPassword = 'securityPasswordRequired';
    if (!validPassword(newPassword)) next.newPassword = 'securityPasswordInvalid';
    if (newPassword !== confirmPassword) next.confirmPassword = 'securityPasswordMismatch';
    setErrors(next);
    if (Object.keys(next).length) {
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }

    const input: ChangePasswordInput = { currentPassword, newPassword, confirmPassword };
    setSubmitError(null);
    submitting.current = true;
    try {
      await mutation.mutateAsync(input);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      mutation.reset();
      changed();
    } catch (error) {
      setSubmitError(actionErrorText(locale, error, true));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      mutation.reset();
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('input')?.focus());
    } finally {
      submitting.current = false;
    }
  }

  const fields = [
    {
      id: 'security-current-password',
      field: 'currentPassword' as const,
      label: 'securityCurrentPassword' as const,
      value: currentPassword,
      autoComplete: 'current-password',
    },
    {
      id: 'security-new-password',
      field: 'newPassword' as const,
      label: 'securityNewPassword' as const,
      value: newPassword,
      autoComplete: 'new-password',
    },
    {
      id: 'security-confirm-password',
      field: 'confirmPassword' as const,
      label: 'securityConfirmPassword' as const,
      value: confirmPassword,
      autoComplete: 'new-password',
    },
  ];

  return (
    <section className="security-panel security-password" aria-labelledby="security-password-title">
      <header>
        <p className="eyebrow">{t(locale, 'securityPasswordEyebrow')}</p>
        <h2 id="security-password-title">{t(locale, 'securityPasswordTitle')}</h2>
        <p>{t(locale, 'securityPasswordIntro')}</p>
      </header>
      <form ref={form} onSubmit={submit} noValidate>
        {fields.map(({ id, field, label, value, autoComplete }) => {
          const error = errors[field];
          const describedBy = [
            field === 'newPassword' ? 'security-password-hint' : null,
            error ? `${id}-error` : null,
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <div className="security-field" data-invalid={!!error} key={field}>
              <label htmlFor={id}>{t(locale, label)}</label>
              <input
                id={id}
                name={field}
                type="password"
                value={value}
                autoComplete={autoComplete}
                minLength={field === 'currentPassword' ? undefined : 8}
                maxLength={256}
                required
                disabled={mutation.isPending}
                aria-invalid={!!error}
                aria-describedby={describedBy || undefined}
                onChange={(event) => update(field, event.target.value)}
              />
              {field === 'newPassword' && (
                <small id="security-password-hint">{t(locale, 'securityPasswordHint')}</small>
              )}
              {error && (
                <p id={`${id}-error`} className="security-field-error">
                  {t(locale, error)}
                </p>
              )}
            </div>
          );
        })}
        {submitError && (
          <p className="security-form-error" role="alert">
            {submitError}
          </p>
        )}
        <button className="btn btn-primary" type="submit" disabled={mutation.isPending}>
          {t(locale, mutation.isPending ? 'securityPasswordSubmitting' : 'securityPasswordSubmit')}
        </button>
      </form>
    </section>
  );
}

function BrowserDates({ locale, browser }: { locale: Locale; browser: TrustedBrowser }) {
  const formatter = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const values = [
    ['securityBrowserCreated', browser.createdAt],
    ['securityBrowserLastUsed', browser.lastUsedAt],
    ['securityBrowserExpires', browser.expiresAt],
  ] as const;
  return (
    <dl className="security-browser-dates">
      {values.map(([label, value]) => (
        <div key={label}>
          <dt>{t(locale, label)}</dt>
          <dd>
            <time dateTime={value}>{formatter.format(new Date(value))}</time>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function TrustedBrowsersPanel({ locale }: { locale: Locale }) {
  const contracts = getSecurityContracts();
  const browsers = useQuery(contracts.trustedBrowsers());
  const revokeOne = useMutation(contracts.revokeTrustedBrowser());
  const revokeAll = useMutation(contracts.revokeAllTrustedBrowsers());
  const confirmAll = useRef<HTMLDialogElement>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const actionPending = revokeOne.isPending || revokeAll.isPending;
  const actionError = revokeOne.error;

  function resetActions() {
    setFeedback(null);
    revokeOne.reset();
    revokeAll.reset();
  }

  return (
    <section className="security-panel security-browsers" aria-labelledby="security-browsers-title">
      <header className="security-browsers-header">
        <div>
          <p className="eyebrow">{t(locale, 'securityBrowsersEyebrow')}</p>
          <h2 id="security-browsers-title">{t(locale, 'securityBrowsersTitle')}</h2>
          <p>{t(locale, 'securityBrowsersIntro')}</p>
        </div>
        <button
          className="btn btn-secondary security-remove-all"
          type="button"
          disabled={actionPending || !browsers.data?.length}
          onClick={() => confirmAll.current?.showModal()}
        >
          {t(locale, 'securityBrowsersRemoveAll')}
        </button>
      </header>

      <div className="security-feedback" aria-live="polite">
        {feedback && <p role="status">{feedback}</p>}
        {actionError != null && <p role="alert">{actionErrorText(locale, actionError)}</p>}
      </div>

      {browsers.isPending ? (
        <SecurityNotice locale={locale} text={t(locale, 'securityBrowsersLoading')} />
      ) : browsers.isError ? (
        <SecurityNotice
          locale={locale}
          text={listErrorText(locale, browsers.error)}
          retry={() => browsers.refetch()}
        />
      ) : browsers.data.length ? (
        <ul className="security-browser-list">
          {browsers.data.map((browser) => {
            const label = browser.label.trim() || t(locale, 'securityBrowserUnnamed');
            const removing = revokeOne.isPending && revokeOne.variables === browser.id;
            return (
              <li className="security-browser-row" key={browser.id}>
                <div className="security-browser-copy">
                  <div className="security-browser-title">
                    <strong dir="auto">{label}</strong>
                    {browser.current && (
                      <span className="security-current-browser">
                        {t(locale, 'securityBrowserCurrent')}
                      </span>
                    )}
                  </div>
                  <BrowserDates locale={locale} browser={browser} />
                </div>
                <button
                  type="button"
                  aria-label={`${t(locale, 'securityBrowserRemove')}: ${label}`}
                  disabled={actionPending}
                  onClick={() => {
                    resetActions();
                    revokeOne.mutate(browser.id, {
                      onSuccess: () => setFeedback(t(locale, 'securityBrowserRemoved')),
                    });
                  }}
                >
                  {t(locale, removing ? 'securityBrowserRemoving' : 'securityBrowserRemove')}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="security-empty">{t(locale, 'securityBrowsersEmpty')}</p>
      )}

      <dialog
        className="security-confirm"
        aria-labelledby="security-remove-all-title"
        ref={confirmAll}
        onCancel={(event) => {
          if (revokeAll.isPending) event.preventDefault();
        }}
      >
        <p className="eyebrow">{t(locale, 'securityBrowsersRemoveAllEyebrow')}</p>
        <h3 id="security-remove-all-title">{t(locale, 'securityBrowsersRemoveAllTitle')}</h3>
        <p>{t(locale, 'securityBrowsersRemoveAllText')}</p>
        {revokeAll.isError && <p role="alert">{actionErrorText(locale, revokeAll.error)}</p>}
        <div>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={revokeAll.isPending}
            onClick={() => confirmAll.current?.close()}
          >
            {t(locale, 'cancel')}
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={revokeAll.isPending}
            onClick={() => {
              resetActions();
              revokeAll.mutate(undefined, {
                onSuccess: () => {
                  confirmAll.current?.close();
                  setFeedback(t(locale, 'securityBrowsersRemovedAll'));
                },
              });
            }}
          >
            {t(
              locale,
              revokeAll.isPending
                ? 'securityBrowsersRemovingAll'
                : 'securityBrowsersConfirmRemoveAll',
            )}
          </button>
        </div>
      </dialog>
    </section>
  );
}

function SecurityView({ locale }: Pick<Props, 'locale'>) {
  const session = useQuery(getAuthContracts().session());
  const logout = useMutation(getAuthContracts().logout());
  const [passwordChanged, setPasswordChanged] = useState(false);

  function signOutAfterPasswordChange() {
    setPasswordChanged(true);
    logout.mutate({ all: true });
  }

  if (passwordChanged)
    return (
      <div className="security-complete" aria-live="polite">
        <p className="eyebrow">{t(locale, 'securityPasswordEyebrow')}</p>
        <h2>{t(locale, 'securityPasswordChangedTitle')}</h2>
        <p>
          {t(
            locale,
            logout.isPending
              ? 'securitySigningOut'
              : logout.isError
                ? 'securitySignOutFailed'
                : 'securityPasswordChangedText',
          )}
        </p>
        <div className="security-complete-actions">
          {logout.isError && (
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => {
                logout.reset();
                logout.mutate({ all: true });
              }}
            >
              {t(locale, 'securityRetrySignOut')}
            </button>
          )}
          {!logout.isPending && !logout.isError && (
            <a className="btn btn-primary" href={signInHref(locale)}>
              {t(locale, 'securitySignInAgain')}
            </a>
          )}
        </div>
      </div>
    );

  if (session.isPending)
    return <SecurityNotice locale={locale} text={t(locale, 'checkingSecurity')} />;
  if (session.isError)
    return (
      <SecurityNotice
        locale={locale}
        text={listErrorText(locale, session.error)}
        retry={() => session.refetch()}
      />
    );
  if (session.data.kind === 'anonymous')
    return (
      <div className="security-sign-in">
        <h2>{t(locale, 'securitySignInTitle')}</h2>
        <p>{t(locale, 'securitySignInText')}</p>
        <a className="btn btn-primary" href={signInHref(locale)}>
          {t(locale, 'securitySignInAction')}
        </a>
      </div>
    );

  return (
    <div className="security-grid">
      <PasswordPanel locale={locale} changed={signOutAfterPasswordChange} />
      <TrustedBrowsersPanel locale={locale} />
    </div>
  );
}

export default function SecurityApp(props: Props) {
  if (!props.available)
    return <SecurityNotice locale={props.locale} text={t(props.locale, 'configuration')} />;
  return (
    <QueryClientProvider client={getQueryClient()}>
      <SecurityView locale={props.locale} />
    </QueryClientProvider>
  );
}
