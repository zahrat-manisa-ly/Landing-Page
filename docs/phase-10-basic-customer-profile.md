# Phase 10 basic customer profile

Status: completed in source; live authenticated read verified, update and restoration pending

## Objective

Provide a localized authenticated profile page where a customer can review account contact information and update the first and last name used across MANISA.

## Contract

- Initial identity comes from `GET /api/v1/auth/me` and the existing shared session query.
- Updates use `PATCH /api/v1/users/c/me` with `CustomerProfileUpdate`.
- The frontend sends only changed `first_name` and `last_name` values.
- Names are trimmed and must contain 1–100 characters.
- Explicit `null`, date of birth, contact identifiers, and unsupported properties are never sent.
- The narrower PATCH `UserResponse` is discarded. A successful mutation immediately refetches `GET /api/v1/auth/me`, and that authoritative `CurrentUserResponse` updates the shared session and header.

## User experience

- Static English and Arabic routes exist at `/en/account/profile/` and `/ar/account/profile/`.
- Anonymous customers receive a secure sign-in link with a validated local return path.
- Authenticated customers can edit first and last name and review email/phone values as read-only information.
- The save action is disabled until a value changes and remains protected against duplicate submission.
- Client validation focuses the first invalid field.
- Backend validation, throttling, expired session, malformed response, and service failures use sanitized messages.
- Successful updates are announced and reflected immediately in the desktop and mobile header identity.

## Security and privacy

- Names and contact values are absent from URLs, session storage, localStorage, logs, and persistent mutation data.
- The only permitted localStorage value in the temporary deployment build remains the documented access-token key.
- Raw backend validation bodies are not rendered.
- Mutation data uses `gcTime: 0` and is not automatically retried. The shared protected transport may repeat the idempotent PATCH once only after refreshing a rejected access token.
- Profile routes are excluded from search indexing.

## Excluded scope

- Date of birth editing and clearing semantics.
- Profile image upload, download, and removal.
- Email or phone changes and their verification flow.
- Password changes, MFA settings, account deletion, and administration.

These require separate contract, security, and design review.

## Verification

- Unit coverage verifies the exact authenticated PATCH body, authoritative current-user refetch, validation rejection, mutation cache policy, and safe profile return paths.
- Browser coverage verifies anonymous protection, trimmed changed-only submissions, duplicate-submit prevention, header synchronization, reload restoration, local validation, sanitized backend rejection, persistent-storage privacy, and Arabic mobile layout.
- The full functional release checks pass with 115 unit tests, 49 mocked Chromium tests, and 27 generated pages.
- The dependency audit reported CVE-2026-112366 through build-time Astro/Vite `picomatch` dependencies on 2026-11-18, when no patched release was available and a forced Astro 5 downgrade was rejected. The lockfile now resolves `picomatch` 4.0.7, and `npm audit` reports zero known vulnerabilities as of 2026-11-19.

## Live follow-up

On 2026-11-22, a disposable-account live run verified `GET /api/v1/auth/me` and the read-only profile rendering through the temporary local-token bridge. The response returned `200` with exact credentialed CORS and passed without rendered alerts. Credentials, profile values, and tokens were not recorded.

A future explicitly approved run may update a name, confirm the header, and restore the original value. Production reload restoration remains blocked because memory-mode login issued no usable refresh cookie.
