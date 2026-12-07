# Temporary access-token storage

Status: active only when explicitly enabled; remove after cookie deployment verification

## Reason

The deployed refresh-cookie flow is not yet available for end-to-end testing. As a temporary bridge, a controlled frontend build may persist the access token returned by login, terms acceptance, MFA verification, registration confirmation, or cookie refresh.

This does not persist a refresh token. The live backend contract does not return a refresh token in response bodies and accepts refresh tokens only through its backend-owned cookie.

## Configuration

Set the following build-time public value only on a controlled testing origin:

```dotenv
PUBLIC_AUTH_ACCESS_TOKEN_STORAGE=local
```

The default and production value is:

```dotenv
PUBLIC_AUTH_ACCESS_TOKEN_STORAGE=memory
```

The setting is a mode name, not a credential. Tokens must never be placed in environment variables or Docker build arguments.

## Behavior

- The temporary localStorage key is `manisa.auth.access-token.temporary`.
- A valid stored access token is restored into the shared in-memory vault before session bootstrap.
- Session bootstrap validates it through `GET /api/v1/auth/me`.
- A protected `401` clears memory and localStorage, then attempts the existing cookie refresh once.
- A successful cookie refresh rotates the persisted access token.
- Logout clears memory and localStorage even when the backend logout request fails.
- Missing, empty, or oversized stored values are removed without being used.
- Storage API failures degrade to memory-only authentication without exposing token values.
- Session storage, URLs, TanStack Query data, rendered errors, and logs remain token-free.

## Risk

Unlike an `HttpOnly` cookie, localStorage is readable by JavaScript executing on the frontend origin. An XSS vulnerability could therefore steal the temporary access token. Enable this mode only for pre-deployment testing, avoid production customer accounts, and keep the access-token lifetime short.

## Rollback

Rollback is deliberately two-stage so old browser storage is removed:

1. Deploy with `PUBLIC_AUTH_ACCESS_TOKEN_STORAGE=memory` or omit the build argument. The memory-mode runtime removes `manisa.auth.access-token.temporary` before authentication starts.
2. Confirm that the deployed `HttpOnly` refresh cookie passes login, reload, rotation, expiry, and logout verification.
3. Keep the cleanup behavior deployed for at least the maximum access-token lifetime.
4. Remove the storage option and adapter from `src/lib/api/token-vault.ts` and `src/lib/api/authenticated-runtime.ts`.
5. Remove `PUBLIC_AUTH_ACCESS_TOKEN_STORAGE` from `src/env.d.ts`, `.env.example`, `.env`, `Dockerfile`, Playwright configuration, and deployment instructions.
6. Restore browser assertions that localStorage is always empty and remove temporary persistence tests.
7. Restore documentation statements that access tokens are exclusively memory-only.

## Verification

Temporary-mode tests must prove successful persistence and reload restoration without another refresh request, rotation after an expired token, cleanup after logout failure, invalid-value cleanup, memory-mode rollback cleanup, and no use of sessionStorage.
