# Phase 11 customer notifications

Status: completed in source; live authenticated read-only verification complete

## Objective

Provide a localized authenticated inbox where customers can review, filter, paginate, mark, and delete backend account notifications without persisting notification data or trusting backend-provided presentation fields.

## Contract

- `GET /api/v1/notifications/me` lists notifications with `all`, `unread`, or `read` status and integer cursor pagination.
- The frontend requests 20 records per page and treats the returned `next` value as an opaque safe integer, including zero.
- `PATCH /api/v1/notifications/me/{notification_id}/read` and `PATCH /api/v1/notifications/me/read-all` update read state.
- `DELETE /api/v1/notifications/me/{notification_id}` removes one notification with a `204` response.
- `DELETE /api/v1/notifications/me` removes every notification with a `204` response.
- Notification identifiers, optional types, timestamps, counts, booleans, and page shapes are runtime-validated. Duplicate identifiers across moving pages are deduplicated; repeated cursors are contract errors.
- `is_read_count` is validated but not displayed until its exact live semantics are confirmed.

## User experience

- Static English and Arabic routes exist at `/en/account/notifications/` and `/ar/account/notifications/`.
- Authenticated desktop and mobile account menus link to the inbox.
- Anonymous customers receive a secure sign-in link with a validated local return path.
- Filter buttons expose all, unread, and read views. Customers can load earlier pages explicitly.
- Unread state is communicated with text as well as color. Optional backend type values are retained only as validated metadata until their presentation semantics are documented.
- Customers can mark one or all notifications as read and delete one notification immediately.
- Delete-all requires an explicit native-dialog confirmation that states the action affects notifications outside the active filter.
- Loading, empty-filter, malformed-response, unavailable, throttled, expired-session, stale-item, mutation-failure, and retry states use localized sanitized copy.

## Architecture

- Typed notification adapters, client operations, TanStack contracts, and lazy browser runtime live under `src/lib/api/notifications/`.
- All operations use the existing authenticated transport, access-token vault, one in-flight refresh, and one protected retry after `401`.
- The shared transport now exposes `protectedVoid` so authenticated `204` operations do not bypass refresh coordination or get misclassified as malformed JSON.
- List keys include filter and page size. Successful mutations invalidate the notification key; only the active view refetches immediately.
- Notification query data remains memory-only and is removed on logout. Mutation data uses `gcTime: 0` and is not automatically retried.

## Security and privacy

- Notification bodies render as React text, never HTML.
- Arbitrary `data` fields are validated as objects and discarded from the UI model.
- Only root-relative same-origin notification paths without protocol-relative prefixes, backslashes, control characters, or excessive length become links. Unsafe and external values are omitted.
- Notification bodies and payload data are absent from URLs, persistent browser storage, logs, and rendered errors.
- Inbox routes are excluded from search indexing.
- The temporary access-token storage exception remains the only permitted localStorage value during controlled pre-deployment testing.

## Excluded scope

- Mobile push registration; the OpenAPI operation explicitly targets Android/iOS FCM and does not support Web Push.
- Polling, WebSockets, background refresh, service workers, and header unread badges.
- A separate notification-detail page or rendering arbitrary backend `data` fields.
- External navigation and automatic locale rewriting of backend links.
- Destructive live-backend lifecycle testing against a non-disposable customer account.

## Verification

- Unit coverage validates protected request parameters, cursor zero, strict response parsing, unsafe-link suppression, page deduplication, cursor-cycle rejection, mutation methods, count validation, authenticated `204` refresh/retry, stable query keys, and zero-retention mutations.
- Browser coverage verifies anonymous protection, safe and unsafe links, pagination, filtering, mark-one/all, delete-one/all, confirmation behavior, malformed-response retry, temporary-storage privacy, header navigation, and Arabic mobile layout.
- Existing authentication, wallet, profile, and travel presentation suites remain release gates.
- The full functional gates pass with 124 unit tests, 56 mocked Chromium tests, 29 generated pages, 51 inspected TypeScript/TSX modules, and zero Astro/React type errors.
- The lockfile resolves `picomatch` 4.0.7, and the dependency audit reports zero known vulnerabilities.

## Live follow-up

On 2026-11-22, a disposable-account live run verified `GET /api/v1/notifications/me` through the temporary local-token bridge. The operation returned `200` with exact credentialed CORS, passed strict runtime validation, and rendered without alerts. Notification bodies, identifiers, tokens, and arbitrary payload data were not recorded. No mark-read or delete operation was requested.

Mark-read and delete lifecycle verification still requires seeded disposable notifications and explicit approval. Production memory-mode acceptance remains blocked because login issued no usable refresh cookie.
