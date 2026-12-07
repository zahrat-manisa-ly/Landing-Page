# Phase 12 account security

Status: completed in source; live trusted-browser read verified, security mutations pending

## Objective

Provide a localized authenticated account-security page where customers can change their password and review or remove MFA browser trust without retaining passwords or presenting trusted browsers as active sessions.

## Approved scope

- `POST /api/v1/auth/me/change-password` with current, new, and confirmation passwords.
- `GET /api/v1/auth/me/trusted-browsers` for the current trusted-browser list.
- `DELETE /api/v1/auth/me/trusted-browsers/{browser_id}` for one browser.
- `DELETE /api/v1/auth/me/trusted-browsers` for every trusted browser.
- Static English and Arabic routes at `/en/account/security/` and `/ar/account/security/`.
- Desktop and mobile account navigation, secure sign-in return paths, responsive layouts, RTL, keyboard access, and screen-reader status/error behavior.

## Password behavior

- The frontend requires a current password, a new password of 8 to 256 characters, and an exact confirmation match before requesting the backend.
- Password fields use the appropriate current/new password-manager autocomplete values.
- Passwords remain only in the active React form and mutation request. They are absent from URLs, query data, persistent storage, logs, backend messages, and rendered errors.
- Successful and failed attempts clear every password field and reset the observed TanStack mutation so completed mutation variables are not retained.
- After a successful change, the frontend requests `POST /api/v1/auth/logout?all=true`, clears local customer state on settlement, and requires sign-in again.
- If global logout cannot be confirmed, the completion view exposes only a retry action. It does not offer a sign-in path that could silently restore an uncleared refresh-cookie session.

The change-password response does not document token or refresh-cookie revocation. Global sign-out behavior therefore remains a live-backend acceptance item rather than a frontend claim.

## Trusted-browser behavior

- Browser records require bounded safe identifiers, labels, RFC 3339 timestamps, and booleans. Duplicate identifiers, unknown fields, malformed dates, dot segments, unsafe path characters, and oversized lists are rejected.
- Empty backend labels receive localized fallback copy in the UI.
- Labels render as React text with automatic direction; timestamps render through locale-aware formatters.
- Current-browser status is communicated with text, not color alone.
- Removing one browser uses a contextual accessible name. Removing every browser requires an accessible native-dialog confirmation.
- Escape cannot dismiss the confirmation dialog while a revoke-all request is pending.
- Trusted-browser removal is described as removing MFA trust. It does not claim to terminate an active authentication session.

## Architecture and session handling

- Typed adapters, client operations, TanStack contracts, and lazy browser runtime live under `src/lib/api/security/`.
- Operations reuse the shared authenticated transport, token vault, one in-flight refresh, and one protected retry after `401`.
- Security query data is memory-only and removed by centralized customer-session teardown.
- Mutations use `gcTime: 0`; password form handling additionally resets observed mutation state immediately after completion.
- Terminal `401` responses clear every private customer cache. Permission-denied `403` responses remain errors and do not discard a valid session.
- Trusted-browser revocations invalidate the security key on success. A stale `404` also invalidates the list so the UI can recover from concurrent changes.
- Missing public API configuration is handled before the lazy authenticated runtime is created.

## Excluded scope

- Email or phone identifier changes; the current contract does not expose a current-password or reauthentication proof.
- Account deletion, profile images, MFA enrollment/settings, recovery-code management, and WebAuthn enrollment.
- Active-session listing or termination; trusted browsers are not treated as sessions.
- A P-018 dashboard conversion or new Figma page identifier. This is an account extension using the established account visual language.
- Live password changes or browser revocations against a non-disposable customer account.

## Verification

- Unit coverage validates request bodies, protected methods, strict browser parsing, dot-segment rejection, duplicate identifiers, refresh/retry, stable keys, mutation retention policy, stale revocations, session teardown, and `401`/`403` separation.
- Browser coverage verifies anonymous gating, browser metadata, one/all revocation, confirmation and pending-dialog behavior, local password validation, successful password change and global logout, logout retry, failed-password field cleanup, malformed-response recovery, header navigation, and Arabic mobile layout.
- Existing authentication, wallet, profile, notification, and travel presentation suites remain release gates.
- The full functional gates pass with 134 unit tests, 66 mocked Chromium tests, 31 generated pages, 58 inspected TypeScript/TSX modules, and zero Astro/React type errors.
- The lockfile resolves `picomatch` 4.0.7, and the dependency audit reports zero known vulnerabilities.

## Live follow-up

On 2026-11-22, a disposable-account live run verified `GET /api/v1/auth/me/trusted-browsers` through the temporary local-token bridge. The operation returned `200` with exact credentialed CORS, passed strict runtime validation, and rendered without alerts. Passwords, tokens, browser identifiers, and labels were not recorded. No password change or browser revocation was requested.

Password-policy errors, global logout after password change, trusted-browser revocation, throttling, and reauthentication still require explicit approval. Production memory-mode acceptance remains blocked because login issued no usable refresh cookie.
