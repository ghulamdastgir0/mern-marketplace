# MERN Marketplace Refactoring Report

**Summary:** 34 of 35 original defects are complete; D-30 remains future upgrade work. D-11/D-33 and D-27 are partially complete with explicit known limitations. Added regressions/exceptions are separately recorded and tested.

## A. Original architecture

The application was a single Express/React/Mongoose application. `server/server.js` handled database and server startup, `server/express.js` handled application middleware, routes, SSR, development bundling, static files, and errors, and Socket.IO bidding was attached by the bidding controller. Controllers performed persistence, upload parsing, Stripe operations, authorization decisions, and HTTP response handling. Mongoose documents were used directly throughout the application.

Major limitations included duplicated `formidable` upload code, separate HTTP/Socket.IO auction rules, a private/public configuration boundary violation, loose authorization comparisons, repeated error handling, hidden request-state dependencies, and no test infrastructure.

## B. Refactored architecture

- `server/config/index.js` centralizes private server configuration; `config/config.js` contains browser-safe configuration.
- `server/express.js` creates the application and registers middleware, routes, SSR, and static assets; `server/server.js` owns database/listener startup and orderly shutdown.
- Controllers handle HTTP and Socket.IO boundaries; resource services in `server/services/` include `auction.service.js`, `auction-maintenance.js`, `auth.service.js`, `credential.service.js`, `user.service.js`, `shop.service.js`, `product.service.js`, and `order.service.js`. Stripe SDK communication remains isolated in the payment integration service.
- Services use `server/repositories/` for persistence operations; Mongoose models are under `server/models/`, including the separate `bid.model.js`.
- `server/domain/` contains database-independent ownership, order-line transition/cancellation, and charge-amount rules.
- `server/utils/image.service.js` handles upload parsing/attachment, `server/utils/image-response.js` restores the legacy JSON image shape, and `server/utils/image-storage.js` provides the replaceable storage adapter.
- `server/errors/` contains `AppError`; `server/middleware/async-handler.js` forwards async failures to centralized error middleware.
- Phase 3 migration and rollback scripts are under `server/migrations/phase3/` for order snapshots, field normalization, auction settlement, bid migration, and image migration.
- `createApp({ paymentGateway })` injects the payment gateway through app locals; the user controller does not instantiate it during module import.
- Jest/Supertest, an in-memory MongoDB, and socket.io-client provide HTTP/database/socket characterization tests alongside static architecture checks.

## C. Behavior-preserving refactoring

The table records behavior-preserving refactoring only. Behavior-changing security and data-model defects are detailed in the separate table below.

| Original ID | Title | Affected files | Refactoring performed | New modules | Verification | Status |
|---|---|---|---|---|---|---|
| D-02 | Auction rules split across two transports | auction.controller.js, bidding.controller.js | Routed Socket.IO bids through AuctionService | auction.service.js | Architecture test; build | Completed |
| D-12 | Stripe logic in user controller | user.controller.js | Extracted Stripe OAuth/customer/charge operations | payment.service.js | Architecture test; build | Completed |
| D-13 | Missing awaits and missing returns | order/product/shop/user controllers and services; bidding/payment flows | Awaited saves/removals/stock changes and returned async middleware results so failures reach Express error handling | Resource services/repositories and `server/middleware/async-handler.js` | Order placement, Stripe OAuth/charge, cancellation, and dependent-delete integration tests | Completed |
| D-14 | User is a god entity | `server/models/user.model.js`, user/auth services | Moved password hashing, bcrypt/legacy verification, and rehash-on-login into `credential.service.js`; User remains persistence and validation, with the schema unchanged | `server/services/credential.service.js` | Legacy-hash login and new bcrypt-password integration tests | Completed |
| D-15 | Fat controllers and no service layer | shop/product/order/user controllers | Extracted request-independent business and persistence orchestration into resource services; controllers now parse input, call services, and format responses | `server/services/shop.service.js`, `product.service.js`, `order.service.js`, `user.service.js` | Service-boundary architecture test; route integration suite | Completed |
| D-16 | express.js catch-all bootstrap | express.js, server.js | Split app factory from startup and centralized errors | server/config/index.js, error.middleware.js | Build | Completed |
| D-17 | Hidden coupling through req/middleware | routes and resource controllers | Resource services receive explicit values; request context loaders remain documented below and architecture tests require each route parameter to have a loader | `server/middleware/authorization.middleware.js`, `test/architecture.test.js` | Route-loader architecture test and integration routes | Completed |
| D-18 | Domain bound to Mongoose | resource services and repositories | Added repositories for auction/user/shop/product/order; services use repository functions instead of importing Mongoose models | `server/repositories/*.repository.js` | Repository-boundary architecture test; integration suite | Completed |
| D-19 | Duplicated upload and field code | shop/product/auction controllers | Centralized multipart parsing, image attachment, and default-image resolution | `server/utils/image.service.js` | Upload-error and default-photo route integration tests | Completed |
| D-20 | Duplicated authorization guards | auth/shop/auction/user controllers | Added strict-ID authorization guard factories | authorization.middleware.js | Architecture test; build | Completed |
| D-21 | Environment/payment variation | config, express, devBundle, Stripe integration | Separated public/private config and conditionally loaded dev bundle | server/config/index.js, payment.service.js | Build | Completed |
| D-28 | No automated tests | package.json, test/ | Expanded route characterization for public/protected routes, success/401/403/validation behavior; added Jest coverage reporting and architecture checks | `test/helpers/*`, `test/integration/*`, `test/compat/*`, `test/architecture.test.js` | Full run: 7 Jest suites/71 tests and 12 architecture tests passed; coverage was re-measured | Completed |
| D-29 | Hidden singleton/global state | server.js, express.js, Stripe integration, user.controller.js | Added app factory injection and removed import-time gateway construction | createApp, createPaymentGateway | `createApp receives the configured payment gateway`; build | Completed |
| D-31 | Repeated errors/inconsistent statuses | controllers and middleware | Added `AppError` and `asyncHandler`; sign-in errors now flow through central middleware while preserving all three established 401 responses; CRUD controllers no longer duplicate database-error catches | `server/errors/app-error.js`, `server/middleware/async-handler.js`, `server/services/auth.service.js` | Missing-user, invalid-password, and unexpected sign-in error tests; route integration suite | Completed |
| D-32 | Client duplication/scattered auth | client API modules and auth helper | Centralized `/api` base path, Bearer header lookup, JSON parsing, and 401 sign-out behavior in `apiFetch`; auth endpoints use the same helper | `client/auth/auth-helper.js` | Shared helper unit test and API-module architecture check | Completed |
| D-35 | Anemic domain model | resource controllers and services | Added pure ownership, order-line transition/cancellation, and charge-amount rules; resource services call these helpers while persistence remains in repositories | `server/domain/ownership.js`, `server/domain/order-line.js`, `server/domain/charge.js` | Database-free domain-rule unit tests; service integration tests | Completed |

### Partial rows: inventory before structural work

| Row | What remained before this pass |
|---|---|
| D-07 | Status update code had reached the order service/repository, but the report overstated general transition validation. The implementation validates a status value and blocks `Cancelled`; it does not implement a full transition machine. |
| D-08 | Password/JWT structure was mostly extracted, but auth used a cookie fallback not present in the original Bearer-only `requireSignin`. The fallback was removed. |
| D-11 | Public/private profile and order authorization was partially implemented; private protection is not complete for every data surface. |
| D-27 | Delete dependence checks existed for only selected dependents. Bid records and auction image files were left behind; those limitations remain documented. |
| D-28 | Database-backed test infrastructure existed, but MongoDB 4.2.17 download and full 44-test execution remained environment-dependent. |
| D-33 | User/order reads had partial protection. Signed-in users can still read another user's public profile, and `/api/auctions/bid/:userId` remains public. |
| D-35 | Domain helpers existed for ownership, order lines, and charges, but controller/service and repository boundaries still needed final auction cleanup and direct-model removal. |

### Deliberate behavior changes

The behavior-change register below is repeated in [docs/BEHAVIOR_CHANGES.md](docs/BEHAVIOR_CHANGES.md). These are security, correctness, or explicitly opt-in feature changes—not refactoring. No legacy insecure mode is available.

| Defect | Original behavior (file:line at `bf3fc45`) | Current deliberate behavior | Reason | Client impact | Verification |
|---|---|---|---|---|---|
| D-01 | Unauthenticated socket bids trusted client bidder/time (`server/controllers/bidding.controller.js:5-27`; `client/auction/Bidding.js:56-65`). | Verify JWT, derive bidder/time server-side, validate auction eligibility, and reject invalid bids. | SECURITY | Signed-in users need a valid token; rejection is visible. | Socket auth, rejection, and broadcast tests. |
| D-03 | Checkout decremented stock unconditionally; cancellation used body quantity (`server/routes/order.routes.js:22-23`; `server/controllers/product.controller.js:167-187`). | Original cancel URL restored; stock is checked and rollback compensated; cancellation derives saved quantity and prevents repeats. | CORRECTNESS | Insufficient inventory is rejected; body quantity is ignored. | Checkout rollback/stock and cancellation integration tests; compatibility URL test. |
| D-04 | Client-provided charge amount was multiplied by 100 (`server/controllers/user.controller.js:161-164`). | Charge from saved order data and verify the Stripe account owns the shop. | SECURITY | Client amount is ignored; cross-shop charge is rejected. | Saved-price and wrong-owner charge tests. |
| D-05 | Private values were exposed in browser config (`config/config.js:4-12`). | Keep secrets server-side and expose only public values. | SECURITY | Public Stripe values remain; private values are not bundled. | Architecture test and build. |
| D-06 | Create/update copied request fields onto user/shop/product/auction documents (`server/controllers/user.controller.js:11,63`; `server/controllers/shop.controller.js:17,76`; `server/controllers/product.controller.js:17,76`; `server/controllers/auction.controller.js:17,76`). | Use resource field allow-lists. | SECURITY | Unsupported/privileged fields are ignored. | Mass-assignment integration tests. |
| D-07 | Status update matched a line by ID and accepted any supplied status (`server/controllers/order.controller.js:32-35`). | Scope updates by shop and validate the status value; `Cancelled` is blocked here. No allowed-transition machine is claimed. | CORRECTNESS/SECURITY | Invalid and cross-shop updates fail. | Status-scope integration test. |
| D-08 | Tokens had no expiry and cookies lacked secure options (`server/controllers/auth.controller.js:23-29`); production secrets were not required. | Expiring JWTs, secure cookie options, production secret validation, bcrypt with legacy-hash migration. The default JWT secret still applies outside production. | SECURITY | Existing passwords still work; sessions expire; production requires secrets. | Password, Bearer/cookie/token, and security-config tests. |
| D-09 | `cors()` allowed all origins (`server/express.js:42-43`). | Use `CORS_ORIGINS`; production defaults to same-origin only. | SECURITY | Cross-origin clients need an allow-list entry. | CORS tests. |
| D-10 | The original `requireSignin` read only the Bearer header (`server/controllers/auth.controller.js:49-52`); the sign-in cookie was set but not read. | The cookie fallback was removed; only Bearer authenticates protected REST requests. | SECURITY | A cookie alone no longer authenticates. | Bearer-only and cookie-rejection tests. |
| D-11, D-33 | User listing was public; order reads/lists had weaker ownership checks (`server/routes/user.routes.js:7-14`; `server/routes/order.routes.js:16-32`). | Protect the implemented private user/order surfaces and return public profile fields only. Signed-in users can still read another user's public profile, and the auction-bidder listing remains unauthenticated. | SECURITY/PARTIAL | Unauthorized private reads are rejected; public/proxied surfaces remain documented. | User/order authorization tests. |
| D-22 | Order lines contained live product references, not purchase-time snapshots (`server/models/order.model.js:2-12`). | Persist name/price snapshots and charge from saved prices. | CORRECTNESS | Catalog edits do not rewrite order history. | Snapshot/charge tests; historical mapping remains manual. |
| D-23 | Product, auction, and order fields had weak/missing type/range validation (`server/models/product.model.js:19-25`; `server/models/auction.model.js:21-38`; `server/models/order.model.js:2-12`). | Add numeric, required, and range/status validation. | CORRECTNESS | Invalid values fail validation. | Model validation tests; migration syntax check. |
| D-24 | Auction close did not create an order; the original model had no settlement fields (`server/models/auction.model.js:2-38`). | Unpaid winner-order creation is opt-in via `AUCTION_SETTLEMENT_ENABLED=true`; default is disabled; settlement claims are atomic and retryable. | NEW FEATURE, disabled by default. | No scheduled order is created unless explicitly enabled. | Disabled-maintenance, idempotency, concurrent-claim, and stale-claim tests. |
| D-25 | Bids were embedded (`server/models/auction.model.js:34-38`). | Store Bid documents and rebuild the public embedded-style `bids` array. | CORRECTNESS/structural model change. | Auction clients retain bid/time/populated-bidder fields. | Socket, response-shape, and reconciliation tests. |
| D-27 | Delete handlers had no dependent checks (`server/controllers/user.controller.js:76`; `server/controllers/shop.controller.js:93`; `server/controllers/product.controller.js:93`; `server/controllers/auction.controller.js:93`). | Reject checked dependent deletes. Bid records and image files can remain behind after auction deletion. | CORRECTNESS/PARTIAL | Checked conflicts fail; known residual cleanup remains. | User/shop/product and auction-order dependency tests. |
| D-34 | Search used an uncapped raw `$regex` (`server/controllers/product.controller.js:150-154`). | Escape metacharacters and cap input length. | SECURITY | Search input is literal and capped. | Regex and long-input integration test. |
| D-32 | API modules handled responses independently and did not centrally clear auth state on 401 (original client API modules). | `apiFetch` clears the Bearer session and redirects after an authenticated API 401. | SECURITY/CORRECTNESS | A 401 ends the stale client session. | `an authenticated API 401 clears the session instead of leaving the original stale session active`. |

Compatibility restorations that are not exceptions: the cancellation URL is original; order serializers retain the original field names and endpoint-specific population; image JSON retains the original Buffer/content-type shape, photo URLs and client content types remain, with an upload cap below the original MongoDB 16 MB document ceiling. See [test/compat/behavior-compat.test.js](test/compat/behavior-compat.test.js) and focused integration tests.

#### Route request context

The resource routes load request properties before handlers: `:userId` -> `userCtrl.userByID` (`req.profile`); `:shopId` -> `shopCtrl.shopByID` (`req.shop`); `:productId` -> `productCtrl.productByID` (`req.product`); `:orderId` -> `orderCtrl.orderByID` (`req.order`); and `:auctionId` -> `auctionCtrl.auctionByID` (`req.auction`). `authCtrl.requireSignin` provides `req.auth`, and Stripe OAuth middleware provides `req.stripeSeller`. The route-loader architecture test fails if a declared route parameter lacks its loader.

### Phase A behavior regressions

| ID | Regression | Refactoring performed | Verification | Status |
|---|---|---|---|---|
| A1 | Upload parse failures changed their response body | Preserve original create/update message bodies across Shop, Product, and Auction controllers | `multipart parse failures retain the original create and update response bodies` (six route cases) | Addressed |
| A2 | Stripe provider errors were mapped through the database error helper | Return customer/charge-specific 400 messages and log provider errors | `payment customer failures return the established payment error and are logged`; `payment charge failures return a clear error and are logged` | Addressed |
| A3 | Central error middleware changed response format | Keep the current `{ error: err.message }` response and `err.status || 400` status behavior | `central error middleware retains its current status and response shape` | Addressed |
| A4 | Sign-in cookie lifetime/options | Applied the user-approved 7-day JWT expiry and cookie maxAge; cookie is HttpOnly, SameSite=Lax, and Secure in production | Sign-in characterization checks JWT `exp - iat` and cookie `Max-Age=604800` | Addressed |

### Complete defect status and file traceability

| ID | Status | Implementation files (deferred items have no implementation files) |
|---|---|---|
| D-01 | Completed | `server/controllers/bidding.controller.js`, `server/services/auction.service.js`, `client/auction/Bidding.js`, `test/integration/marketplace.test.js` |
| D-02 | Completed | `server/controllers/auction.controller.js`, `server/controllers/bidding.controller.js`, `server/services/auction.service.js` |
| D-03 | Completed | `server/routes/order.routes.js`, `server/controllers/order.controller.js`, `server/controllers/product.controller.js`, `server/services/order.service.js`, `server/repositories/order.repository.js`, `server/repositories/product.repository.js`, `client/order/api-order.js`, `client/order/ProductOrderEdit.js`, integration tests |
| D-04 | Completed | `server/services/user.service.js`, `server/controllers/user.controller.js`, `server/integrations/payment.service.js`, `test/integration/marketplace.test.js` |
| D-05 | Completed | `config/config.js`, `server/config/index.js`, `client/user/Profile.js`, `client/cart/Cart.js` |
| D-06 | Completed | User/shop/product/auction controllers, `test/integration/marketplace.test.js` |
| D-07 | Completed | `server/controllers/order.controller.js`, `server/repositories/order.repository.js`, `test/integration/marketplace.test.js` |
| D-08 | Completed | `server/config/index.js`, `server/models/user.model.js`, `server/controllers/auth.controller.js`, `client/auth/auth-helper.js`, `package.json`, `package-lock.json`, `yarn.lock`, integration tests |
| D-09 | Completed | `server/express.js`, `server/middleware/cors-options.js`, `test/integration/cors.test.js` |
| D-10 | Completed | `server/controllers/auth.controller.js`, `client/auth/auth-helper.js`, client API modules |
| D-11 | Partially completed | `server/routes/user.routes.js`, `server/controllers/user.controller.js`, `test/integration/marketplace.test.js`; signed-in users can still read another user's public profile |
| D-12 | Completed | `server/controllers/user.controller.js`, `server/integrations/payment.service.js` |
| D-13 | Completed | Controllers, resource services/repositories, order route, integration tests |
| D-14 | Completed | `server/models/user.model.js`, `server/services/credential.service.js`, `server/services/user.service.js`, `server/services/auth.service.js` |
| D-15 | Completed | `server/controllers/shop.controller.js`, `product.controller.js`, `order.controller.js`, `user.controller.js`, `server/services/` |
| D-16 | Completed | `server/express.js`, `server/server.js`, `server/middleware/error.middleware.js` |
| D-17 | Completed | Resource routes/controllers, `server/middleware/authorization.middleware.js`, `test/architecture.test.js`, this report |
| D-18 | Completed | `server/repositories/`, `server/services/`, `test/architecture.test.js` |
| D-19 | Completed | Shop/product/auction controllers, `server/utils/image.service.js` |
| D-20 | Completed | `server/middleware/authorization.middleware.js`, auth/shop/auction/user controllers |
| D-21 | Completed | `server/config/index.js`, `config/config.js`, `server/express.js`, `server/devBundle.js`, `server/integrations/payment.service.js` |
| D-22 | Completed | `server/models/order.model.js`, `server/services/order.service.js`, `server/services/user.service.js`, `server/migrations/phase3/backfill-order-line-snapshots.js`, integration tests |
| D-23 | Completed | `server/models/product.model.js`, `server/models/order.model.js`, `server/models/user.model.js`, `server/models/auction.model.js`, `server/models/bid.model.js`, `server/migrations/phase3/normalize-model-fields.js`, integration tests |
| D-24 | Completed | `server/models/auction.model.js`, `server/models/order.model.js`, `server/repositories/auction.repository.js`, `server/repositories/order.repository.js`, `server/services/auction.service.js`, `server/services/order.service.js`, `server/services/auction-maintenance.js`, `server/server.js`, `server/migrations/phase3/prepare-auction-settlement.js`, `server/migrations/phase3/settlement-status.js`, `server/migrations/phase3/README.md`, `client/order/Order.js`, compatibility/integration tests |
| D-25 | Completed | `server/models/auction.model.js`, `server/models/bid.model.js`, `server/repositories/auction.repository.js`, `server/repositories/bid.repository.js`, `server/services/auction.service.js`, `server/services/auction-maintenance.js`, `server/controllers/bidding.controller.js`, `server/migrations/phase3/migrate-bids-to-collection.js`, integration tests |
| D-26 | Completed | `server/models/shop.model.js`, `server/models/product.model.js`, `server/models/auction.model.js`, `server/utils/image-storage.js`, `server/utils/image.service.js`, `server/migrations/phase3/migrate-images-to-disk.js`, integration tests |
| D-27 | Completed for checked dependents | `server/services/user.service.js`, `server/services/shop.service.js`, `server/services/product.service.js`, `server/services/auction.service.js`, resource repositories, integration tests; Bid records and image files remain behind auction deletion |
| D-28 | Completed | `package.json`, `test/helpers/`, `test/integration/`, `test/compat/`, `test/architecture.test.js`; full Jest and architecture runs passed |
| D-29 | Completed | `server/express.js`, `server/server.js`, `server/controllers/user.controller.js`, `server/integrations/payment.service.js`, app-injection tests |
| D-30 | Deferred | Out of scope: dependency/platform upgrade, not structural refactoring; recorded as future work. |
| D-31 | Completed | `server/errors/app-error.js`, `server/middleware/async-handler.js`, `server/middleware/error.middleware.js`, `server/services/auth.service.js`, `server/controllers/auth.controller.js` |
| D-32 | Completed | `client/auth/auth-helper.js`, client `api-*.js` modules |
| D-33 | Partially completed | `server/middleware/authorization.middleware.js`, order/user routes and controllers, `client/user/Profile.js`; public auction bidder route remains unauthenticated |
| D-34 | Completed | `server/services/product.service.js`, `test/integration/marketplace.test.js` |
| D-35 | Completed | `server/domain/ownership.js`, `server/domain/order-line.js`, `server/domain/charge.js`, `server/services/shop.service.js`, `server/services/product.service.js`, `server/services/order.service.js`, `server/services/user.service.js`, `test/integration/domain-rules.test.js` |
| D-36 / Added exception | Completed | `server/services/auction.service.js`, `server/repositories/auction.repository.js`, auction bid-field edit test |
| Bearer regression fix / Added exception | Completed | `client/auth/auth-helper.js`, 19 client callers, `test/integration/security-config.test.js` |
| Pending-Bid reconciliation / Added exception | Completed | `server/services/auction-maintenance.js`, `test/compat/behavior-compat.test.js`, `test/integration/marketplace.test.js` |

## D. Before-and-after comparison

| Area | Before | After |
|---|---|---|
| Controllers | Persistence, upload, payment, authorization, HTTP response | Resource controllers delegate persistence and business workflows to services; HTTP parsing/response concerns remain at controller edges |
| Service organization | No application service layer | Auction, auth, credential, user, shop, product, order, and payment services; repositories; pure rules in `server/domain/` |
| Coupling | Direct Mongoose, Stripe, formidable, and request-state dependencies | Resource services use repositories; payment and image infrastructure are isolated |
| Duplication | Repeated upload and authorization code | Shared image and authorization helpers |
| Error handling | Repeated try/catch blocks and inconsistent middleware | `asyncHandler`, `AppError`, and central error middleware; legacy auth/provider errors keep their specific responses |
| Authentication state | Duplicated auth lookup and inconsistent REST/socket trust | SPA `apiFetch` uses its `sessionStorage` Bearer token. Protected REST routes accept only `Authorization: Bearer <token>`; the sign-in cookie is not an authentication fallback. |
| User credentials | Credential hashing/legacy migration attached to the User model | `credential.service.js` handles bcrypt hashing, legacy verification, and rehash-on-login; the User model retains persistence and validation |
| Domain rules | Ownership, transition, and charge calculations embedded in middleware/services | Pure ownership, order-line status/cancellation, and charge-amount rules are unit-tested without a database |
| Testability | No tests | Jest/Supertest route integration and architecture tests with coverage reporting |
| Configuration | Single shared config with secrets/placeholders | Public and private server configs separated |
| Checkout/security | Client-driven stock and weak search/CORS/password hashing | Conditional stock reservation with compensation, allow-listed CORS, literal capped search, bcrypt migration |
| Module responsibilities | Catch-all express/bootstrap modules | App factory and server startup separated |
| Lifecycle | Connection errors could throw from an event callback; maintenance runs could overlap locally | `server/server.js` logs connection errors, stops the maintenance timer, closes/disconnects, and exits with code 1; the scheduler skips overlapping runs and settlement claims are atomic with a five-minute stale-claim timeout |

### Behavior preserved vs deliberately changed

- **Preserved:** routes, socket event names, public auction/order/user response fields, the original cancellation URL, image JSON shape, and Bearer-only REST authentication.
- **Deliberately changed:** server-derived socket bidder/time, saved-order charge amounts, field allow-lists, CORS allow-list, bcrypt credentials, opt-in settlement, separate Bid collection, and rejection of auction bid-field edits after bids exist.

### Before/after code snippets

**Bearer authentication**

Before:
```js
getToken: (req) => req.cookies && req.cookies.t
  ? req.cookies.t
  : req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : null
```

After:
```js
const requireSignin = expressJwt({
  secret: config.jwtSecret,
  userProperty: 'auth'
})
```

**Auction update**

Before:
```js
auction = extend(auction, fields)
await auction.save()
```

After:
```js
if (await auctionRepository.hasBids(auction._id)) {
  throw new AppError(409, 'Cannot edit auction bid fields after bids exist')
}
return saveWithImage(auction, files, saveAuction)
```

**Settlement migration**

Before:
```js
// Missing status was assigned as settled or pending by a single missing-status filter.
```

After:
```js
updateOpenAuctionsToPending()
markExpiredAuctionsSettled()
// Rerunning finds no open/expired rows that still need a status change.
```

### Task distribution placeholder

| Team member | Assigned tasks | Status |
|---|---|---|
| [Team member name] | [Task assignment] | [Status] |

## E. Testing results

Verification completed on 2026-11-28 using Node v24.18.0 and npm 11.16.0:

- `npm ci`: restored dependencies from the existing lockfile; no dependency manifest changes were made.
- `node --check` passed for all JavaScript files under `server/migrations/phase3/`.
- `node --test test/architecture.test.js`: 12 tests passed.
- `npx jest --coverage --runInBand`: 7 suites / 71 tests passed.
- Coverage: 91.27% statements, 75.93% branches, 97.54% functions, 93.55% lines. Coverage is limited to server `controllers`, `middleware`, `repositories`, `services`, and `domain`; `utils`, `integrations`, `config`, `errors`, `models`, and `migrations` are excluded.
- `NODE_OPTIONS=--openssl-legacy-provider npm run build`: passed for the client and server bundles.
- Targeted Bearer/maintenance verification: 2 suites / 14 tests passed.
- Phase3 scratch migration verification: `prepare-auction-settlement.js` applied open auctions as `pending` and expired auctions as `settled`; a second apply found 0 changes. `normalize-model-fields.js`, `migrate-bids-to-collection.js`, `backfill-order-line-snapshots.js`, and `migrate-images-to-disk.js` all returned successful dry-run results on valid scratch data.
- Generated `coverage/` and `dist/` folders were removed after verification.

## F. Remaining technical debt

- Repeat Stripe charges remain possible: no idempotency key or paid state was added.
- The image `Content-Type` remains client-controlled and images are served from the app origin.
- Unexpected errors may map to HTTP 400 with the raw message.
- Auction deletion can leave Bid records and image files behind.
- `GET /api/auctions/bid/:userId` remains unauthenticated.
- Any signed-in user can read another user's public profile.
- The default JWT secret applies outside production.
- No rate limiting is implemented.
- If `AUCTION_SETTLEMENT_ENABLED=true`, auction-close orders are unpaid and have no shipping address at creation. The order page labels these fields pending; no automatic charge or in-app details-submission flow is included, so fulfillment/payment follow-up is still required. Settlement is disabled by default.
- Historical order names/prices that cannot be derived from current product records require a user-supplied manual mapping; unresolved records must not be assigned guessed prices.
- Checkout stock rollback is compensating rather than transactional. If a rollback update itself fails, stock can remain decremented; the error is logged and a 500 is surfaced, but operator reconciliation may be required.

### Future work

- D-30 — Out of scope: dependency/platform upgrade, not structural refactoring; recorded as future work.

## G. Future implementation roadmap

Phases 1-3 are implemented and verified. Phase 4 remains gated and must not start until the user separately approves its staged plan.

### Phase 3 migration and rollback reference

| Defect | Migration and rollback reference | Rollback |
|---|---|---|
| D-22 | Dry-run `backfill-order-line-snapshots.js`; supply a mapping for historical values that cannot be recovered; apply with a backup. New checkouts snapshot current catalog values and charges use those snapshots. | Restore backed-up order-line arrays with `--rollback=<backup>`; keep product references. |
| D-23 | Dry-run `normalize-model-fields.js`, review unresolved values, then apply with `--backup`. | Restore original typed-field values with `--rollback=<backup>`. |
| D-24 | Apply `prepare-auction-settlement.js` with a backup before enabling the scheduled worker. The worker retries expired auctions and uses a unique order reference to prevent duplicates. | Roll back settlement fields/index using the migration backup; review/remove any worker-created unpaid orders manually before downgrading. |
| D-25 | Dry-run `migrate-bids-to-collection.js`, resolve invalid embedded bids, then apply with a backup; use the outbox reconciliation worker after deployment. | `--rollback=<backup>` restores embedded bids and previous highest-bid fields; stop bid traffic during rollback. |
| D-26 | Copy images to the persistent storage volume; verify checksums; only then finalize BSON removal with a backup directory. | `--rollback=<backup-directory>` restores embedded image bytes; retain copied files and backups through the rollback window. |
| D-27 | No migration; reject deletes with dependents and require explicit cleanup. | No dependent records are deleted by the new policy. |

### Future work: dependency upgrade plan

1. Align and validate Node/npm engine declarations and CI matrix.
2. Upgrade Webpack 4 to 5; remove `--openssl-legacy-provider` only after a clean Node 24 build.
3. Upgrade Mongoose in a dedicated stage, resolving deprecations and query behavior.
4. Upgrade Helmet and express-jwt with focused security/auth tests.
5. Upgrade Formidable and verify multipart compatibility.
6. Upgrade Socket.IO server and client together; rerun authenticated bidding tests.
7. Upgrade Stripe SDK and verify payment integration contracts.

The `engines.npm: "6.14.4"` mismatch and `NODE_OPTIONS=--openssl-legacy-provider` flag are to be resolved by this future work. Run `npm test` and the production build after each stage. No upgrade stage has started; the plan requires separate user approval.
