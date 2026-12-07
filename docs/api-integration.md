# Backend API integration boundary

The current backend foundation and customer-authentication roadmap are documented in the [authentication phase index](backend-auth-implementation-plan.md). The implemented direct transport and TanStack boundaries are detailed in [Phase 3](phase-3-browser-auth-transport.md) and [Phase 4](phase-4-tanstack-auth-contracts.md). This guide remains focused on the flight API boundary that the backend will provide later.

## What exists versus what is unknown

The frontend has a working request/normalization boundary with synthetic coverage. Authentication and the read-only profile, wallet, notification, and trusted-browser operations have also been exercised against the test backend through the controlled temporary token bridge. Flight operations, production refresh-cookie behavior, rate limits, and mutation lifecycles remain incomplete, so **live integration is not complete**.

The three current service operations are `airports(query)`, `search(criteria, cursor?)`, and `offer(id)`. All endpoint paths begin blank. No backend endpoints are invented in production configuration.

Adapt `src/lib/api/adapter.ts` to the API's authoritative schema. The default mapping is deliberately strict and accepts only the view-model envelopes below. An incompatible payload produces `invalidResponse`, not a misleading empty state or a zero price. If the backend needs a search token, revision, request ID, additional headers or extra context when loading an offer, add that to the service/contract and URL-safe flow after reviewing its sensitivity.

## Current view-model envelopes

The definitive TypeScript models are in `src/lib/domain/types.ts`.

```ts
// Airport lookup response after backend normalization
{ airports: Airport[] }

// Search response after backend normalization
{ offers: FlightOffer[], total: number, nextCursor: string | null }

// Offer detail response after backend normalization
{ offer: FlightOffer }
```

The default lookup request uses a `q` query parameter. GET search uses normalized form parameters from `searchToParams`; POST search uses a JSON object. These are replaceable adapter mappings, not asserted backend requirements. Search method and cookie credential mode are configurable.

### Money

```ts
interface Money {
  amountMinor: number; // Safe, nonnegative integer
  currency: string; // Three-letter uppercase code
  decimals: number; // Explicit scale; never assume two decimals
}
```

`priceScope` explicitly distinguishes `total` from `per-adult`. The frontend does not multiply per-adult prices into an invented booking total. Cheapest ranking is disabled for mixed currency/scale/scope groups. Search rejects offers in a currency different from the requested currency. Currency exchange and authoritative taxes/fees belong to the backend.

### Itineraries

Each offer contains one or more journeys. A journey contains ordered segments with named origin/destination airports, their IANA time zones, offset-aware timestamps, airline identity, flight number and provider-supplied duration. Date-only search values are not converted through UTC. Displayed itinerary times use each airport's time zone; local-day arrival offsets are separate from durations.

The adapter rejects invalid dates, missing time zones, arrival-before-departure, duplicate IDs, invalid enum values and unsafe amounts. It does not invent missing terminals, baggage limits, airline names, availability or expiry.

### Fares and expiry

A fare has its own authoritative price, availability, baggage descriptions and change/refund rules. Selection changes the displayed fare and rules but does not purchase, reserve or revalidate it. `expiresAt` and availability determine whether a result can be selected; the detail page re-fetches from the API. Final backend revalidation and booking-draft creation are gated by [Phase 8](phase-8-traveler-details.md); payment remains later scope.

### Pagination and filter scope

The current UI filters and sorts **loaded offers only**. This is explicitly disclosed whenever the API returns another cursor. Load-more merges by offer ID and replaces refreshed entries; it does not append duplicates. Repeated cursors and inconsistent totals are treated as contract errors. A server-side filtering implementation needs the actual backend's filter/facet/pagination contract and must replace this behavior before large-inventory acceptance.

## Transport behavior

Requests use JSON accept headers, locale negotiation, a timeout, cancellation, an explicit credential policy, `cache: no-store`, and no automatic retries. A later search cannot overwrite the current UI after cancellation. Loading, empty inventory, no filter matches, HTTP errors, malformed responses, network failures and timeouts are distinct states.

HTTP 401/403 map to an authentication error, 404 to missing data, 409/410 to changed/expired availability, 429 to throttling, and other failures to service unavailable. Raw backend bodies, stack traces and passenger information are not displayed. Adapt status mapping if the real contract differs. A request ID can be retained in the typed error for diagnostic correlation, but no external telemetry service is configured.

## Authentication and production security

Customer authentication uses generated OpenAPI types and direct browser requests. The bearer access token is held in the shared vault and is memory-only by default; the backend owns the `HttpOnly` refresh cookie. Authentication requests use `credentials: include`. Cross-origin access requires backend CORS and cookie configuration; it does not work merely by setting a frontend flag. No private key belongs in a public environment variable. A controlled pre-deployment build may use the documented [temporary access-token storage](temporary-access-token-storage.md); production and session storage remain persistence-free.

See the [browser authentication transport](phase-3-browser-auth-transport.md), [TanStack authentication contracts](phase-4-tanstack-auth-contracts.md), and [live verification phase](phase-7-live-backend-verification.md) for refresh, retry, query, CORS, and cookie behavior. Passenger data handling, payment idempotency, and signed events still require authoritative backend contracts before checkout implementation.

## Customer wallet

The read-only customer wallet uses generated contracts for `/api/v1/wallet/me/wallets` and `/api/v1/wallet/me/history` through the shared authenticated transport. Customers can select among returned currency wallets; each wallet's declared precision controls lossless minor-unit formatting, and the selected wallet ID is included in history requests and query keys. Monetary strings are never converted through `number`. Wallet query data is memory-only and cleared on logout. See [Phase 9](phase-9-customer-wallet-foundation.md).

Customer deposits and payment actions remain later slices. Production checkout is blocked because the contract has no production customer order-creation operation; `/api/v1/orders/me/test` is development-only and is not used by the frontend.

## Customer profile

The basic profile uses the existing `/api/v1/auth/me` session and `PATCH /api/v1/users/c/me`. Only changed non-null first and last names are sent. The PATCH response is not used to replace the richer session shape; the frontend refetches `/api/v1/auth/me` after success and updates the shared session cache. See [Phase 10](phase-10-basic-customer-profile.md).

Date of birth, profile images, identifier changes, and account deletion remain separate security-sensitive slices.

## Customer notifications

The authenticated notification inbox uses `GET`, `PATCH`, and `DELETE` operations under `/api/v1/notifications/me` through the shared protected transport. Lists use explicit read-status filters and integer cursor pagination. Notification bodies and optional type values are validated as text, arbitrary `data` values are discarded, and backend URLs become links only when they are safe root-relative same-origin paths. Delete-all uses the contract's bodyless `204` response. Query data is memory-only and cleared on logout. See [Phase 11](phase-11-customer-notifications.md).

The `is_read_count` field is validated but not presented until live semantics are confirmed. Mobile push registration, polling, header badges, external navigation, and destructive live lifecycle verification remain excluded.

## Account security

Password changes and trusted-browser management use the protected operations under `/api/v1/auth/me`. Password values remain in the active form and request only; successful and failed attempts clear the fields and observed mutation variables. A successful change requests global logout and clears local customer state, while a failed logout exposes a retry instead of claiming refresh-cookie revocation. Trusted-browser records are strictly validated and are presented as MFA trust, not active sessions. See [Phase 12](phase-12-account-security.md).

Trusted-browser revocations accept only the contract's bodyless `204` success response and invalidate the trusted-browser query after completion.

## Public banners

The home page reads `/api/v1/banners` without credentials and renders priority-ordered images in a manually controlled carousel. Banner identifiers, HTTPS URLs, image content types, expiration values, and priorities are strictly validated. The current API supplies no alt text, locale, dimensions, or navigation target, so images remain decorative and never create inferred links. Empty, unavailable, or malformed banner responses leave the existing home page intact.

Identifier changes, account deletion, profile images, MFA settings/enrollment, recovery codes, and active-session management remain separate slices requiring additional contract and security review.

## Integration acceptance checklist

Confirm endpoint definitions and sandbox access; normalize actual success/error responses; confirm currency scope and airport time zones; test empty/malformed/expired responses; verify auth and CORS; exercise pagination and filter semantics; run browser tests against staging without interceptions; verify browser reload/back behavior; review redacted diagnostics; record evidence before marking integration complete.
