import { useRef, useState } from 'react';
import { QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { route, t } from '../../i18n/index.ts';
import { ApiError } from '../../lib/api/errors.ts';
import {
  getAuthContracts,
  getQueryClient,
  type CurrentUser,
  type CustomerNameUpdate,
} from '../../lib/api/auth/index.ts';
import type { Locale } from '../../lib/domain/types.ts';

interface Props {
  locale: Locale;
  available: boolean;
}

type NameField = 'first_name' | 'last_name';
type NameErrors = Partial<Record<NameField, 'profileNameRequired' | 'profileNameTooLong'>>;

function signInHref(locale: Locale): string {
  const search = new URLSearchParams({ returnTo: route(locale, 'account/profile') });
  return `${route(locale, 'auth/sign-in')}?${search}`;
}

function errorText(locale: Locale, error: unknown): string {
  if (!(error instanceof ApiError)) return t(locale, 'profileUnavailable');
  if (error.status === 422 || error.code === 'invalidResponse') return t(locale, 'profileInvalid');
  if (error.code === 'rateLimited') return t(locale, 'rateLimited');
  if (error.code === 'unauthorized') return t(locale, 'profileSessionExpired');
  return t(locale, 'profileUnavailable');
}

function ProfileNotice({
  locale,
  text,
  retry,
}: {
  locale: Locale;
  text: string;
  retry?: () => void;
}) {
  return (
    <div className="profile-notice" role={retry ? 'alert' : 'status'}>
      <p>{text}</p>
      {retry && (
        <button className="btn btn-secondary" type="button" onClick={retry}>
          {t(locale, 'retry')}
        </button>
      )}
    </div>
  );
}

function ProfileForm({ locale, user }: { locale: Locale; user: CurrentUser }) {
  const updateProfile = useMutation(getAuthContracts().updateProfile());
  const [firstName, setFirstName] = useState(user.first_name);
  const [lastName, setLastName] = useState(user.last_name);
  const [errors, setErrors] = useState<NameErrors>({});
  const [saved, setSaved] = useState(false);
  const submitting = useRef(false);

  const normalizedFirst = firstName.trim();
  const normalizedLast = lastName.trim();
  const unchanged = normalizedFirst === user.first_name && normalizedLast === user.last_name;

  function change(field: NameField, value: string) {
    if (field === 'first_name') setFirstName(value);
    else setLastName(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
    setSaved(false);
    updateProfile.reset();
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const next: NameErrors = {};
    if (!normalizedFirst) next.first_name = 'profileNameRequired';
    else if (normalizedFirst.length > 100) next.first_name = 'profileNameTooLong';
    if (!normalizedLast) next.last_name = 'profileNameRequired';
    else if (normalizedLast.length > 100) next.last_name = 'profileNameTooLong';
    setErrors(next);
    if (Object.keys(next).length) {
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }

    const input: CustomerNameUpdate = {};
    if (normalizedFirst !== user.first_name) input.first_name = normalizedFirst;
    if (normalizedLast !== user.last_name) input.last_name = normalizedLast;
    if (!Object.keys(input).length) return;

    submitting.current = true;
    try {
      const updated = await updateProfile.mutateAsync(input);
      setFirstName(updated.first_name);
      setLastName(updated.last_name);
      setSaved(true);
    } catch {
      setSaved(false);
    } finally {
      submitting.current = false;
    }
  }

  const contact = [
    ['profileEmail', user.email],
    ['profilePhone', user.phone_number],
  ] as const;

  return (
    <div className="profile-grid">
      <section className="profile-editor" aria-labelledby="profile-form-title">
        <header>
          <p className="eyebrow">{t(locale, 'profileFormEyebrow')}</p>
          <h2 id="profile-form-title">{t(locale, 'profileFormTitle')}</h2>
          <p>{t(locale, 'profileFormIntro')}</p>
        </header>
        <form onSubmit={submit} noValidate>
          <label className="profile-field" data-invalid={!!errors.first_name}>
            <span>{t(locale, 'profileFirstName')}</span>
            <input
              name="first-name"
              value={firstName}
              onChange={(event) => change('first_name', event.target.value)}
              autoComplete="given-name"
              maxLength={101}
              required
              disabled={updateProfile.isPending}
              dir="auto"
              aria-invalid={!!errors.first_name}
              aria-describedby={errors.first_name ? 'profile-first-name-error' : undefined}
            />
          </label>
          {errors.first_name && (
            <p className="profile-field-error" id="profile-first-name-error">
              {t(locale, errors.first_name)}
            </p>
          )}
          <label className="profile-field" data-invalid={!!errors.last_name}>
            <span>{t(locale, 'profileLastName')}</span>
            <input
              name="last-name"
              value={lastName}
              onChange={(event) => change('last_name', event.target.value)}
              autoComplete="family-name"
              maxLength={101}
              required
              disabled={updateProfile.isPending}
              dir="auto"
              aria-invalid={!!errors.last_name}
              aria-describedby={errors.last_name ? 'profile-last-name-error' : undefined}
            />
          </label>
          {errors.last_name && (
            <p className="profile-field-error" id="profile-last-name-error">
              {t(locale, errors.last_name)}
            </p>
          )}
          {updateProfile.isError && (
            <p className="profile-error" role="alert">
              {errorText(locale, updateProfile.error)}
            </p>
          )}
          {saved && (
            <p className="profile-success" role="status">
              {t(locale, 'profileSaved')}
            </p>
          )}
          <div className="profile-actions">
            <button
              className="btn btn-primary"
              type="submit"
              disabled={updateProfile.isPending || unchanged}
            >
              {t(locale, updateProfile.isPending ? 'profileSaving' : 'profileSave')}
            </button>
            {unchanged && !saved && <span>{t(locale, 'profileNoChanges')}</span>}
          </div>
        </form>
      </section>

      <aside className="profile-contact" aria-labelledby="profile-contact-title">
        <p className="eyebrow">{t(locale, 'profileContactEyebrow')}</p>
        <h2 id="profile-contact-title">{t(locale, 'profileContactTitle')}</h2>
        <p>{t(locale, 'profileContactIntro')}</p>
        <dl>
          {contact.map(([label, value]) => (
            <div key={label}>
              <dt>{t(locale, label)}</dt>
              <dd dir="auto">{value ?? t(locale, 'profileNotProvided')}</dd>
            </div>
          ))}
        </dl>
        <small>{t(locale, 'profileReadOnly')}</small>
      </aside>
    </div>
  );
}

function ProfileView({ locale, available }: Props) {
  const session = useQuery(getAuthContracts().session());

  if (!available) return <ProfileNotice locale={locale} text={t(locale, 'configuration')} />;
  if (session.isPending)
    return <ProfileNotice locale={locale} text={t(locale, 'checkingProfile')} />;
  if (session.isError)
    return (
      <ProfileNotice
        locale={locale}
        text={errorText(locale, session.error)}
        retry={() => session.refetch()}
      />
    );
  if (session.data.kind === 'anonymous')
    return (
      <div className="profile-sign-in">
        <h2>{t(locale, 'profileSignInTitle')}</h2>
        <p>{t(locale, 'profileSignInText')}</p>
        <a className="btn btn-primary" href={signInHref(locale)}>
          {t(locale, 'profileSignInAction')}
        </a>
      </div>
    );
  return <ProfileForm locale={locale} user={session.data.user} />;
}

export default function ProfileApp(props: Props) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <ProfileView {...props} />
    </QueryClientProvider>
  );
}
