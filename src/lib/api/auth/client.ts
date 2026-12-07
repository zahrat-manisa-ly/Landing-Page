import {
  createAuthenticatedTransport,
  type AuthenticatedFetcher,
  type AuthenticatedTransport,
} from '../authenticated-transport.ts';
import { ApiError } from '../errors.ts';
import type { AccessTokenVault } from '../token-vault.ts';
import type {
  AuthSession,
  ConfirmRegistrationInput,
  CustomerNameUpdate,
  CurrentTerms,
  CurrentUser,
  ForgotPasswordInput,
  ForgotPasswordResult,
  InvitationAcceptanceInput,
  InvitationAcceptanceResult,
  LoginInput,
  LoginTransition,
  MfaChallenge,
  MfaSelection,
  MfaVerificationTransition,
  RegistrationInput,
  ResendRegistrationOtpInput,
  ResetPasswordInput,
  TermsTransition,
  VerifyMfaInput,
} from './types.ts';

export interface AuthApiOptions {
  baseUrl: string;
  fetcher?: AuthenticatedFetcher;
  vault?: AccessTokenVault;
  transport?: AuthenticatedTransport;
}

export interface AuthApi {
  session(signal?: AbortSignal): Promise<AuthSession>;
  currentUser(signal?: AbortSignal): Promise<CurrentUser>;
  currentTerms(signal?: AbortSignal): Promise<CurrentTerms>;
  updateProfile(input: CustomerNameUpdate, signal?: AbortSignal): Promise<CurrentUser>;
  login(input: LoginInput, signal?: AbortSignal): Promise<LoginTransition>;
  acceptTerms(transactionToken: string, signal?: AbortSignal): Promise<TermsTransition>;
  selectMfa(challengeToken: string, methodId: string, signal?: AbortSignal): Promise<MfaSelection>;
  verifyMfa(input: VerifyMfaInput, signal?: AbortSignal): Promise<MfaVerificationTransition>;
  logout(all?: boolean, signal?: AbortSignal): Promise<void>;
  register(input: RegistrationInput, signal?: AbortSignal): Promise<void>;
  confirmRegistration(input: ConfirmRegistrationInput, signal?: AbortSignal): Promise<CurrentUser>;
  resendRegistrationOtp(input: ResendRegistrationOtpInput, signal?: AbortSignal): Promise<void>;
  forgotPassword(input: ForgotPasswordInput, signal?: AbortSignal): Promise<ForgotPasswordResult>;
  resetPassword(input: ResetPasswordInput, signal?: AbortSignal): Promise<void>;
  acceptInvitation(
    input: InvitationAcceptanceInput,
    signal?: AbortSignal,
  ): Promise<InvitationAcceptanceResult>;
}

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function tokenFrom(value: unknown): string | null {
  const data = object(value);
  return data && typeof data.access_token === 'string' && data.access_token.length <= 32768
    ? data.access_token
    : null;
}

function challengeFrom(value: unknown): MfaChallenge | null {
  const data = object(value);
  if (
    !data ||
    typeof data.challenge_token !== 'string' ||
    typeof data.expires_in !== 'number' ||
    !Array.isArray(data.methods) ||
    (data.preferred_method !== null && typeof data.preferred_method !== 'string') ||
    typeof data.recovery_available !== 'boolean'
  )
    return null;
  return {
    challengeToken: data.challenge_token,
    expiresIn: data.expires_in,
    methods: data.methods as MfaChallenge['methods'],
    preferredMethod: data.preferred_method,
    recoveryAvailable: data.recovery_available,
  };
}

function proofBody(input: VerifyMfaInput) {
  const body = {
    challenge_token: input.challengeToken,
    trust_browser: input.trustBrowser ?? false,
    browser_label: input.browserLabel ?? 'Browser',
  };
  if (input.proof.kind === 'code') return { ...body, code: input.proof.code };
  if (input.proof.kind === 'recovery') return { ...body, recovery_code: input.proof.recoveryCode };
  return { ...body, credential: input.proof.credential };
}

export function createAuthApi(options: AuthApiOptions): AuthApi {
  const transport =
    options.transport ??
    createAuthenticatedTransport({
      baseUrl: options.baseUrl,
      ...(options.fetcher ? { fetcher: options.fetcher } : {}),
      ...(options.vault ? { vault: options.vault } : {}),
    });
  const { client, execute, executeVoid, bearer } = transport;
  const withToken = transport.protected;

  async function currentUser(signal?: AbortSignal): Promise<CurrentUser> {
    return withToken<CurrentUser>((token) =>
      client.GET('/api/v1/auth/me', { headers: bearer(token), signal }),
    );
  }

  async function completeAuthentication(
    value: unknown,
    signal?: AbortSignal,
  ): Promise<CurrentUser> {
    const token = tokenFrom(value);
    if (!token) throw new ApiError('invalidResponse');
    transport.setToken(token);
    try {
      return await execute(() => client.GET('/api/v1/auth/me', { headers: bearer(token), signal }));
    } catch (error) {
      transport.clearToken();
      throw error;
    }
  }

  async function loginTransition(value: unknown, signal?: AbortSignal): Promise<LoginTransition> {
    if (tokenFrom(value))
      return { kind: 'authenticated', user: await completeAuthentication(value, signal) };
    const data = object(value);
    if (data && typeof data.transaction_token === 'string')
      return { kind: 'termsRequired', transactionToken: data.transaction_token };
    const challenge = challengeFrom(value);
    if (challenge) return { kind: 'mfaRequired', challenge };
    throw new ApiError('invalidResponse');
  }

  return {
    async session(signal) {
      try {
        return { kind: 'authenticated', user: await currentUser(signal) };
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return { kind: 'anonymous' };
        throw error;
      }
    },
    currentUser,
    async updateProfile(input, signal) {
      await withToken((token) =>
        client.PATCH('/api/v1/users/c/me', {
          body: input,
          headers: bearer(token),
          signal,
        }),
      );
      return currentUser(signal);
    },
    currentTerms: (signal) => execute(() => client.GET('/api/v1/terms/current', { signal })),
    async login(input, signal) {
      const result = await execute(() =>
        client.POST('/api/v1/auth/login', { body: input, signal }),
      );
      return loginTransition(result, signal);
    },
    async acceptTerms(transactionToken, signal) {
      const result = await execute(() =>
        client.POST('/api/v1/auth/login/accept-terms', {
          body: { transaction_token: transactionToken },
          signal,
        }),
      );
      const transition = await loginTransition(result, signal);
      if (transition.kind === 'termsRequired') throw new ApiError('invalidResponse');
      return transition;
    },
    selectMfa: (challengeToken, methodId, signal) =>
      execute(() =>
        client.POST('/api/v1/mfa/select', {
          body: { challenge_token: challengeToken, method_id: methodId },
          signal,
        }),
      ),
    async verifyMfa(input, signal) {
      const result = await execute(() =>
        client.POST('/api/v1/mfa/verify', { body: proofBody(input), signal }),
      );
      if (tokenFrom(result))
        return { kind: 'authenticated', user: await completeAuthentication(result, signal) };
      const data = object(result);
      if (data && typeof data.settings_token === 'string' && typeof data.expires_in === 'number')
        return {
          kind: 'settingsGranted',
          settingsToken: data.settings_token,
          expiresIn: data.expires_in,
        };
      throw new ApiError('invalidResponse');
    },
    async logout(all = false, signal) {
      try {
        await withToken((token) =>
          client.POST('/api/v1/auth/logout', {
            params: { query: { all } },
            headers: bearer(token),
            signal,
          }),
        );
      } finally {
        transport.clearToken();
      }
    },
    async register(input, signal) {
      await executeVoid(() => client.POST('/api/v1/auth/register', { body: input, signal }));
    },
    async confirmRegistration(input, signal) {
      const result = await execute(() =>
        client.POST('/api/v1/auth/register/confirm', { body: input, signal }),
      );
      return completeAuthentication(result, signal);
    },
    async resendRegistrationOtp(input, signal) {
      await executeVoid(() =>
        client.POST('/api/v1/auth/register/resend-registration-otp', { body: input, signal }),
      );
    },
    forgotPassword: (input, signal) =>
      execute(() => client.POST('/api/v1/auth/forgot-password', { body: input, signal })),
    async resetPassword(input, signal) {
      await executeVoid(() => client.POST('/api/v1/auth/reset-password', { body: input, signal }));
    },
    acceptInvitation: (input, signal) =>
      execute(() => client.POST('/api/v1/customers/invitations/accept', { body: input, signal })),
  };
}
