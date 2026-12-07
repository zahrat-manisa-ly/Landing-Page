# Phase 9 customer wallet foundation

Status: completed in source; live authenticated read-only wallet verified through the temporary bridge

## Objective

Provide an authenticated, read-only customer wallet area without exposing unfinished money mutations or treating generic test orders as flight bookings.

## Approved scope

- `GET /api/v1/wallet/me/wallets` for the customer's currency wallet summaries and precision.
- `GET /api/v1/wallet/me/history` for cursor-paginated ledger activity.
- English, Arabic, LTR, RTL, responsive, keyboard, and screen-reader support.
- Desktop and mobile account navigation.
- Anonymous sign-in return paths and explicit loading, empty, malformed, unavailable, and retry states.

Deposits, transfers, withdrawals, rewards, loans, generic checkout, payment polling, and recovery are outside this first slice. All `/api/v1/admin/**` operations and `POST /api/v1/orders/me/test` remain excluded.

## Money contract

The backend-specific wallet decision is:

- Currency codes must be three uppercase ASCII letters.
- Each wallet supplies a nonnegative `currency_precision`; the frontend formats that wallet's minor units with exactly that scale.
- Monetary values remain decimal strings and are never converted through JavaScript `number`.
- Book and available balances may be negative; reserved balance must be nonnegative.
- The frontend does not infer a relationship between book, reserved, and available balances.

Malformed currency codes or precision, duplicate wallet identifiers or currencies, malformed values, invalid identifiers, invalid timestamps, duplicate journals, repeated cursors, and currency changes between pages are contract errors.

## Architecture

- Extracted a reusable authenticated OpenAPI transport shared by authentication and wallet operations.
- Preserved the shared bearer-token vault, backend-owned refresh cookies, one in-flight refresh, and one protected retry after `401`; controlled test builds may use the documented temporary access-token storage mode.
- Added strict wallet wire adapters and UI-facing models under `src/lib/api/wallet/`.
- Added stable TanStack wallet-list and wallet-scoped history keys with automatic retries disabled.
- Wallet query data remains memory-only and is removed on logout.
- Added localized static routes at `/en/account/wallet/` and `/ar/account/wallet/` with a React wallet island.

## Security

- Wallet values are absent from URLs and persistent browser storage.
- Access and refresh tokens are absent from query data, URLs, logs, and rendered errors. Production memory mode also excludes them from persistent storage; the temporary testing exception is documented separately.
- Raw backend errors are not displayed.
- Financial endpoints are requested only after an authenticated session is established.
- Wallet pages are excluded from search indexing.

## Verification

- Unit coverage validates transport authorization, refresh coordination, strict response parsing, per-currency precision, cursor pagination, wallet-scoped keys, and cache cleanup.
- Browser coverage verifies anonymous protection, authenticated balances, pagination, malformed-response retry, header navigation, RTL/mobile layout, and empty persistent storage.
- Existing authentication and travel regression suites remain release gates.

On 2026-11-22, a disposable-account live run verified the then-current `GET /api/v1/wallet/me` and `GET /api/v1/wallet/me/history` contracts through the temporary local-token bridge. The current multi-wallet `/api/v1/wallet/me/wallets` contract still requires a fresh live read-only run. Wallet values were not logged or persisted. No wallet mutation was requested. Production memory-mode acceptance remains blocked because login issued no usable refresh cookie.

## Next wallet slice

Customer deposits may follow after confirming deposit lifecycle statuses, identifier semantics, and Tlync return behavior. Any backend-returned provider action must be valid HTTPS, contain no URL credentials, and use top-level navigation. Redirect parameters are never authoritative payment success; the authenticated backend status is.

Generic customer checkout remains blocked until the backend exposes production order creation and documents order/payment identifiers, terminal statuses, business errors, and idempotency behavior. The development-only test-order endpoint must not ship as customer behavior.
