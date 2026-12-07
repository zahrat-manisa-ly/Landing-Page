# Phase 7 live backend verification

Status: completed with explicit post-deployment refresh-cookie follow-up

Tested: 2026-11-15 through 2026-11-22 against `https://test.zahrat-manisa.ly`

## Objective

Verify the generated contracts and direct browser authentication architecture against the separate backend in an environment that matches production CORS, HTTPS, domains, and cookie behavior.

Mocked frontend tests are necessary but cannot prove browser cookie acceptance, preflight behavior, rotation semantics, or deployment-domain policy.

## Backend contract gates

Resolve and document:

- Access-token lifetime or expiry metadata.
- Refresh-cookie name, path, host/domain, lifetime, `Secure`, `HttpOnly`, and `SameSite` attributes.
- Refresh-token rotation and replay behavior.
- Cookie clearing on current-session and all-session logout.
- Runtime error responses omitted from `openapi.json`.
- Remaining success payloads typed as unconstrained `unknown`.
- Required email/phone identifier rules where schemas currently allow neither.
- WebAuthn request/response shapes and supported browsers.

Update `openapi.json` and regenerate frontend types when the authoritative contract changes.

## CORS and cookie matrix

Test at minimum:

- Local frontend to local backend.
- Deployed frontend and backend on same-site subdomains, if applicable.
- The actual production-like cross-site arrangement, if applicable.
- Allowed exact origin with credentials.
- Rejected unknown origin.
- Preflight for JSON mutations and `Authorization`.
- Refresh cookie set, sent, rotated, expired, and deleted in browser developer tools.

Wildcard origins are invalid when credentials are enabled.

## End-to-end authentication matrix

- Anonymous bootstrap.
- Normal login and reload restoration.
- Terms-required login.
- Each enabled MFA method.
- Invalid and expired OTPs.
- Recovery-code verification.
- WebAuthn where enabled.
- Registration, confirmation, and resend.
- Forgot/reset password with neutral responses.
- Invitation acceptance.
- Current-session and all-session logout.
- Concurrent expired-token requests and single refresh behavior.
- Refresh rejection, backend outage, throttling, and malformed response handling.

No staging secrets, passwords, OTPs, or tokens may be committed to tests or logs.

## Quality gates

- `npm run openapi:check`.
- Astro and core TypeScript checks.
- Unit and browser suites.
- Static production build.
- Dependency audit.
- English/Arabic and LTR/RTL review.
- Keyboard and screen-reader review of authentication screens.
- Performance review for authentication bundles and startup requests.
- Existing homepage and flight presentation contracts.

Visual approval remains separately blocked until the seven exact Figma assets are supplied and reviewed.

## Verification run

The test backend is reachable over HTTPS and exposes its OpenAPI document. The reviewed document was synchronized to `openapi.json`, and frontend declarations were regenerated. The contract adds concrete success payloads to several authentication mutations, including registration, logout, password reset, password change, and identifier operations.

Normal customer login was manually confirmed against the live backend on 2026-11-17. Credentials and returned tokens were not recorded. Reload restoration currently uses the explicitly enabled temporary access-token storage bridge; this does not verify the deployed refresh cookie.

As a temporary measure for deployment testing, the `200` response from `POST /api/v1/auth/refresh` is unconstrained in OpenAPI. The frontend does not trust that response: it validates the payload at runtime, accepts only a non-empty string `access_token`, and rejects missing or malformed tokens as `invalidResponse`. Access tokens remain in memory by default; controlled test builds may enable the separately documented [temporary localStorage bridge](temporary-access-token-storage.md). The backend should restore a typed refresh response after its cookie deployment behavior is finalized.

The live contract still does not define:

- Access-token expiry metadata.
- Refresh-cookie security attributes or lifetime.
- Common runtime authentication errors such as `400`, `401`, `403`, `409`, and `429`.
- A schema rule requiring an email or phone identifier.
- Concrete WebAuthn option and credential shapes.

### CORS result

A credentialed preflight to `/api/v1/auth/login` from `http://localhost:4321` with JSON and `Authorization` headers returns `200`, the exact origin, and `Access-Control-Allow-Credentials: true`. An unknown origin returns `400` without `Access-Control-Allow-Origin`. Wildcard origin configuration is not used.

The non-mocked live Chromium gate confirms that anonymous refresh reaches the HTTPS backend, returns a browser-readable `401`, renders the anonymous sign-in state, sets no cookie, and leaves local and session storage empty.

### Account read-only follow-up

On 2026-11-22, an artifact-free headed Chromium run used a disposable password-only customer account. Credentials, tokens, cookie values, wallet values, profile values, notification bodies, browser identifiers, and browser labels were not recorded. Traces, screenshots, video, and the HTML reporter were disabled. A request interceptor blocked every mutation except login, refresh, and current-session logout before network transmission.

The memory-mode login succeeded, but the backend issued no new `HttpOnly` authentication cookie. Production-style navigation and reload restoration therefore remain blocked; this run provides direct evidence that the accepted refresh-cookie follow-up is still unresolved.

The controlled temporary local-token bridge then verified live `200` responses and exact credentialed CORS for:

- `GET /api/v1/auth/me` on the profile route.
- `GET /api/v1/wallet/me` and `GET /api/v1/wallet/me/history`.
- `GET /api/v1/notifications/me`.
- `GET /api/v1/auth/me/trusted-browsers`.

All four account pages passed their runtime adapters without rendered alerts. The temporary access token was the only localStorage key, sessionStorage remained empty, current-session logout returned `200`, browser storage was cleared, and a final refresh returned `401`. No profile, wallet, notification, password, or trusted-browser data was changed.

### Local quality gates

- Generated OpenAPI contract drift check passed.
- Astro and core TypeScript checks passed with two existing `FormEvent` deprecation hints and no errors.
- Source-boundary inspection passed for 43 TypeScript/TSX modules, with the temporary localStorage exception restricted to the token-vault module.
- All 113 unit tests passed, including runtime validation of the temporary unconstrained refresh response and temporary-token restoration, rotation, and cleanup.
- Static production build generated 25 pages.
- All 44 mocked Chromium functional tests passed, including login reload restoration and logout cleanup in temporary storage mode.
- Dependency audit reports zero known vulnerabilities after updating Astro to `7.4.12`.
- The no-JavaScript browser test now uses Playwright's configured base URL instead of a stale hardcoded port.

### Accepted post-deployment follow-up

Phase 7 is closed by explicit project decision with refresh-cookie verification deferred until deployment. This deferral is not evidence that cookie refresh works. The following checks remain required before production memory mode is accepted:

- Refresh-cookie acceptance, attributes, sending, rotation, expiry, and deletion.
- Reload restoration with `PUBLIC_AUTH_ACCESS_TOKEN_STORAGE=memory`.
- Current-session and all-session logout cookie clearing.
- Concurrent expired-token requests, refresh rejection, throttling, and outage handling against the live backend.
- Live terms, MFA, recovery, registration, confirmation, resend, password recovery, and invitation paths as those backend features are enabled for release.

Credentials, OTPs, tokens, and recovery codes remain excluded from source, logs, and this report. Sensitive steps will be entered manually against the deployed environment.

## Completion decision

Phase 7 is complete because the live contract was synchronized, exact-origin local CORS and anonymous bootstrap were verified, normal live login succeeded, the temporary deployment bridge is tested and documented, and all local release gates pass. Refresh-cookie behavior is an explicitly accepted deployment follow-up.

Completing this phase does not declare authentication production-ready in memory mode.

## Post-deployment release criteria

Authentication is production-ready only when:

- The deployed browser accepts and sends the refresh cookie as designed.
- CORS permits only approved frontend origins.
- Access-token refresh, retry, rotation, and logout behavior pass against the live backend.
- Every customer authentication screen passes the supported browser and locale matrix.
- Known OpenAPI gaps are resolved or explicitly accepted with documented behavior.
- Production memory mode leaves no authentication secret in persistent browser storage, URLs, application logs, or TanStack query data; the temporary localStorage exception has been disabled and cleaned up.
