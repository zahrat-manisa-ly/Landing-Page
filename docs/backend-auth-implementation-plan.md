# Backend authentication implementation plan

Updated: 2026-11-19

## Objective

Integrate customer authentication from the separate backend without weakening the implemented MANISA travel presentation contract.

The frontend is a static Astro application. Browser React islands call the backend directly through generated OpenAPI types, `openapi-fetch`, and TanStack Query.

```text
React island -> TanStack Query -> external backend
```

There is no Astro BFF, frontend authentication API, Redis session store, or frontend-owned refresh cookie. Controlled test builds may temporarily persist the access token as documented in [temporary access-token storage](temporary-access-token-storage.md).

## Approved decisions

- Preserve the homepage, flight search, results, and offer-detail layouts and information.
- Generate wire types from the checked-in `openapi.json`.
- Keep the bearer access token in JavaScript memory by default; permit only the documented temporary pre-deployment storage mode.
- Let the backend own the refresh token in an `HttpOnly` cookie.
- Never put authentication tokens in session storage, URLs, public environment variables, or TanStack query data; localStorage is limited to the explicit temporary access-token exception.
- Use direct credentialed browser requests and require exact-origin backend CORS.
- Keep terms and MFA workflow tokens in the active authentication React root only.
- Restart incomplete terms/MFA login after a page reload rather than persisting temporary tokens.
- Exclude administration screens from this customer-facing frontend.
- Support English, Arabic, RTL, responsive layouts, keyboard use, and visible focus in all new screens.

## Phase status

| Phase                                            | Scope                                                | Status                      |
| ------------------------------------------------ | ---------------------------------------------------- | --------------------------- |
| [Phase 1](phase-1-regression-baseline.md)        | Travel UI regression baseline                        | Completed                   |
| [Phase 2](phase-2-openapi-static-foundation.md)  | Static Astro and generated OpenAPI foundation        | Completed                   |
| [Phase 3](phase-3-browser-auth-transport.md)     | Memory-only access token and refresh transport       | Completed in source         |
| [Phase 4](phase-4-tanstack-auth-contracts.md)    | TanStack customer-auth contracts                     | Completed                   |
| [Phase 5](phase-5-customer-auth-screens.md)      | Customer authentication screens                      | Completed in source         |
| [Phase 6](phase-6-header-session-integration.md) | Header and session integration                       | Completed in source         |
| [Phase 7](phase-7-live-backend-verification.md)  | Live backend, CORS, cookie, and release verification | Completed; refresh deferred |

## Completed contract surface

The frontend currently defines typed contracts for:

- Login and terms acceptance.
- MFA method selection and verification.
- Refresh, current user, and logout.
- Current terms.
- Registration, confirmation, and OTP resend.
- Forgot/reset password.
- Customer invitation acceptance.
- Customer first-name and last-name profile updates with authoritative session refetch.
- Customer notification listing, filtering, read-state changes, and deletion.
- Customer password changes with post-change global sign-out and trusted-browser listing/revocation.

Google login, MFA enrollment/settings, identifier changes, account deletion, profile images, and other account-security operations are outside the current customer-auth contract layer.

## Source boundaries

```text
openapi.json                              Authoritative checked-in backend schema
src/lib/api/generated/openapi.d.ts       Generated TypeScript wire declarations
src/lib/api/auth/client.ts                Direct browser transport and refresh coordination
src/lib/api/token-vault.ts                Shared access-token storage boundary
src/lib/api/authenticated-transport.ts    Shared refresh and protected-request transport
src/lib/api/auth/types.ts                 UI-facing transition types
src/lib/api/auth/queries.ts               TanStack query/mutation option factories
src/lib/api/auth/query-client.ts          Shared browser QueryClient
src/lib/api/auth/runtime.ts               Lazy public-environment binding
src/lib/api/notifications/                Strict customer notification contracts and runtime
src/lib/api/security/                     Password and trusted-browser contracts and runtime
tests/unit/auth-api.test.ts                Transport and contract tests
```

The existing flight boundary under `src/lib/api/` remains separate. It preserves current frontend flight view models until authoritative backend flight operations exist.

## Current verification

The completed source passes:

- OpenAPI generated-contract drift checking.
- Astro and React typechecking with no errors and two existing `FormEvent` deprecation hints.
- Strict core TypeScript.
- Source-boundary inspection of 58 TypeScript/TSX modules.
- 134 unit tests.
- Static production generation of 31 pages.
- 66 functional Chromium tests.
- Dependency audit reports zero known vulnerabilities with the lockfile resolving `picomatch` 4.0.7.

Seven exact Figma image exports remain missing, so approved visual snapshots are still blocked.

## Deployment prerequisites

Before customer authentication can be accepted for production, the backend must support:

- Credentialed CORS for the exact frontend origin.
- `Authorization` and JSON mutation preflights.
- A production-safe `HttpOnly`, `Secure` refresh cookie.
- Cookie attributes compatible with the deployed frontend/backend sites.
- Refresh rotation, replay rejection, expiration, and logout clearing.
- Stable runtime error responses for the customer authentication operations.

The frontend cannot infer or fix these deployment policies from OpenAPI alone.

## Known contract gaps

- `TokenResponse` does not declare access-token expiration.
- Refresh-cookie behavior is absent from `openapi.json`.
- The live schema now types several successful mutation responses; remaining unconstrained responses still require review.
- Most runtime authentication errors are undocumented.
- Password-change token and refresh-cookie revocation semantics are undocumented.
- Trusted-browser identifiers are opaque strings and removal does not document active-session effects.
- Several identifier schemas allow neither email nor phone.
- WebAuthn options and credentials are opaque objects.

Phase 7 synchronized the live schema, verified exact-origin local CORS and anonymous bootstrap, and recorded successful normal login. A 2026-11-22 read-only follow-up verified the live profile, wallet, notification, and trusted-browser GET contracts through the temporary local-token bridge, plus current-session logout cleanup. Memory-mode login still issued no usable `HttpOnly` authentication cookie, so refresh-cookie restoration, rotation, expiry, and deletion remain deferred until deployment.

## Release acceptance

Customer authentication is complete only when:

- Phase 5 screens and Phase 6 header integration are implemented.
- Phase 7 is completed and its deferred post-deployment refresh-cookie matrix passes.
- Login, terms, MFA, registration, recovery, invitation, refresh, and logout work against the deployed backend.
- Production memory mode leaves no token or authentication proof in persistent browser storage, URLs, logs, or TanStack query data; the temporary access-token exception has been disabled and cleaned up.
- English, Arabic, RTL, keyboard, responsive, accessibility, and error-state checks pass.
- Existing homepage and flight presentation tests remain passing.
- Visual approval is completed after the missing exact assets are supplied.
