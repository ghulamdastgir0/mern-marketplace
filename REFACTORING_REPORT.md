# MERN Marketplace Refactoring Report

**Summary:** 34 structural defects completed; D-30 recorded as future upgrade work.

## A. Original architecture

The application was a single Express/React/Mongoose application. `server/server.js` handled database and server startup, `server/express.js` handled application middleware, routes, SSR, development bundling, static files, and errors, and Socket.IO bidding was attached by the bidding controller. Controllers performed persistence, upload parsing, Stripe operations, authorization decisions, and HTTP response handling. Mongoose documents were used directly throughout the application.

Major limitations included duplicated `formidable` upload code, separate HTTP/Socket.IO auction rules, a private/public configuration boundary violation, loose authorization comparisons, repeated error handling, hidden request-state dependencies, and no test infrastructure.

## B. Refactored architecture

- `server/config/index.js` centralizes private server configuration; `config/config.js` contains browser-safe configuration.
- `server/express.js` creates the application and registers middleware, routes, SSR, and static assets; `server/server.js` owns database/listener startup and orderly shutdown.
- Controllers handle HTTP and Socket.IO boundaries; resource services in `server/services/` include `auction.service.js`, `auction-maintenance.js`, `auth.service.js`, `credential.service.js`, `user.service.js`, `shop.service.js`, `product.service.js`, and `order.service.js`. Stripe SDK communication remains isolated in the payment integration service.
- Services use `server/repositories/` for persistence operations; Mongoose models are under `server/models/`, including the separate `bid.model.js`.
- `server/domain/` contains database-independent ownership, order-line transition/cancellation, and charge-amount rules.
- `server/utils/image.service.js` handles upload parsing and attachment; `server/utils/image-storage.js` provides the replaceable image-storage adapter.
- `server/errors/` contains `AppError`; `server/middleware/async-handler.js` forwards async failures to centralized error middleware.
- Phase 3 migration and rollback scripts are under `server/migrations/phase3/` for order snapshots, field normalization, auction settlement, bid migration, and image migration.
- `createApp({ paymentGateway })` injects the payment gateway through app locals; the user controller does not instantiate it during module import.
- Jest/Supertest, an in-memory MongoDB, and socket.io-client provide HTTP/database/socket characterization tests alongside static architecture checks.

## C. Behavior-preserving refactoring

The table records behavior-preserving refactoring only. Behavior-changing security and data-model defects are detailed in the separate table below.

| Original ID | Title | Affected files | Refactoring performed | New modules | Verification | Status |
|---|---|---|---|---|---|---|
| D-02 | Auction rules split across two transports | auction.controller.js, bidding.controller.js | Routed Socket.IO bids through AuctionService | auction.service.js | Architecture test; build | Completed |
| D-05 | Server secrets shipped in browser bundle | config/config.js, Profile.js, Cart.js | Removed private values from browser config and added server-only config | server/config/index.js | Architecture test; build | Completed |
| D-10 | Cookie typo and duplicate auth transport | `server/controllers/auth.controller.js`, `client/auth/auth-helper.js`, client API modules | Completed with documented exception: both cookie and Bearer transports remain. The SPA uses Bearer through `apiFetch`; the HttpOnly `SameSite=Lax` cookie is a same-origin fallback. State-changing routes accept cookie-only requests; no CSRF token or Origin validation is present. | — | Bearer and cookie-only protected requests, including a cookie-only profile update | Completed |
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
| D-28 | No automated tests | package.json, test/ | Expanded route characterization for public/protected routes, success/401/403/validation behavior; added Jest coverage reporting and architecture checks | `test/helpers/*`, `test/integration/*`, `test/architecture.test.js` | Final `npm test`: 56 Jest tests and 9 architecture tests; 90.26% statements | Completed |
| D-29 | Hidden singleton/global state | server.js, express.js, Stripe integration, user.controller.js | Added app factory injection and removed import-time gateway construction | createApp, createPaymentGateway | `createApp receives the configured payment gateway`; build | Completed |
| D-31 | Repeated errors/inconsistent statuses | controllers and middleware | Added `AppError` and `asyncHandler`; sign-in errors now flow through central middleware while preserving all three established 401 responses; CRUD controllers no longer duplicate database-error catches | `server/errors/app-error.js`, `server/middleware/async-handler.js`, `server/services/auth.service.js` | Missing-user, invalid-password, and unexpected sign-in error tests; route integration suite | Completed |
| D-32 | Client duplication/scattered auth | client API modules and auth helper | Centralized `/api` base path, Bearer header lookup, JSON parsing, and 401 sign-out behavior in `apiFetch`; auth endpoints use the same helper | `client/auth/auth-helper.js` | Shared helper unit test and API-module architecture check | Completed |
| D-35 | Anemic domain model | resource controllers and services | Added pure ownership, order-line transition/cancellation, and charge-amount rules; resource services call these helpers while persistence remains in repositories | `server/domain/ownership.js`, `server/domain/order-line.js`, `server/domain/charge.js` | Database-free domain-rule unit tests; service integration tests | Completed |

### Behavior-changing fixes (Phases 2-3)

| ID | Title | Affected files | Change and verification | Status |
|---|---|---|---|---|
| D-01 | Auction bidding trusts the client | `server/controllers/bidding.controller.js`, `server/services/auction.service.js`, `client/auction/Bidding.js`, `test/integration/marketplace.test.js` | Authenticate Socket.IO connections; derive bidder from verified identity; atomically validate timing, seller, minimum/current bid, and amount. Socket tests cover authentication, acceptance, and rejection without broadcast. | Completed |
| D-03 | Unsafe checkout stock changes and cancellation | `server/routes/order.routes.js`, order/product controllers, services and repositories, client order API/components, tests | Reserve stock with a quantity filter, aggregate duplicate lines, compensate failures, derive cancel quantity from saved order data, and prevent repeat cancellation/status changes/charging cancelled lines. Stock, rollback, tampering, and cancellation regressions pass. | Completed |
| D-04 | Client-controlled charge amount and incomplete charge authorization | `server/services/user.service.js`, `server/controllers/user.controller.js`, `server/integrations/payment.service.js`, tests | Calculate cents from saved price/quantity; verify Stripe profile owns the shop; reject cross-shop and cancelled order lines. Charge authorization/pricing regressions pass. | Completed |
| D-06 | Mass assignment of privileged fields | User/shop/product/auction controllers; `test/integration/marketplace.test.js` | Apply operation-specific allow-lists; transfer Stripe OAuth data outside the request body. Mass-assignment integration cases pass. | Completed |
| D-07 | Order status update weakly scoped | `server/controllers/order.controller.js`, `server/repositories/order.repository.js`, tests | Scope line updates by cart item and shop, validate enum status, and reject no-match updates. Shop-scope/status tests pass. | Completed |
| D-08 | Weak credentials/secrets | `server/config/index.js`, `server/services/credential.service.js`, `server/models/user.model.js`, auth controller/service, client auth modules, tests | Keep production secret checks and seven-day JWT expiry; bcrypt new passwords and transparently migrate legacy hashes. New/legacy password tests pass. | Completed |
| D-09 | Unrestricted CORS | `server/express.js`, `server/middleware/cors-options.js`, `test/integration/cors.test.js` | Apply `CORS_ORIGINS`; production defaults to no cross-origin permission, non-production preserves permissive behavior. CORS tests pass. | Completed |
| D-11 | Public user list exposes personal data | `server/routes/user.routes.js`, `server/controllers/user.controller.js`, tests | Require sign-in and return only public profile fields. Unauthorized and whitelist tests pass. | Completed |
| D-22 | Order lines lack purchase-time snapshots | Order models/services, `server/migrations/phase3/backfill-order-line-snapshots.js`, tests | Persist catalog name/price snapshots; charges use saved prices; historical values require explicit mapping. Snapshot/tampering tests pass. | Completed |
| D-23 | Redundant and weakly typed data | User/product/order/auction/bid models and `server/migrations/phase3/normalize-model-fields.js` | Add numeric/string types and validators for quantity, price, bids, order lines, and payment identifiers. Validation and migration syntax checks pass. | Completed |
| D-24 | Auctions are not linked to orders | Auction/order models, repositories/services, `server/services/auction-maintenance.js`, `server/server.js`, client order view, migration, tests | Scheduled worker skips overlapping local runs; atomic database claims prevent competing workers from taking the same auction, with five-minute stale-claim recovery. It idempotently creates one unpaid winner order. Concurrent claim, settlement, and stale-claim tests pass. Address/payment follow-up is manual; no automatic charge. | Completed |
| D-25 | Embedded bids weak structure | Auction/Bid models, repositories/services, `server/migrations/phase3/migrate-bids-to-collection.js`, tests | Store referenced Bid documents, preserve atomic bid compare-and-set, and reconcile pending/orphaned outbox entries. Socket and reconciliation tests pass. | Completed |
| D-26 | Binary images in documents | Image models/services and `server/migrations/phase3/migrate-images-to-disk.js` | Store images under `IMAGE_STORAGE_DIR`, retain legacy read fallback, preserve photo routes, and provide checksum/backup migration. Upload/photo tests pass. | Completed |
| D-27 | Deletes can orphan dependent records | User/shop/product/auction services and repositories, tests | Reject dependent deletes with 409, including auctions linked to orders. Dependent-delete tests pass. | Completed |
| D-33 | Missing authorization on order and user endpoints | Authorization middleware, order/user routes/controllers, `client/user/Profile.js`, tests | Protect buyer order access and same-user list/placement; return a public profile whitelist. Authorization tests pass. | Completed |
| D-34 | User input used as a regular expression | `server/services/product.service.js`, tests | Escape regex metacharacters and cap search length at 100; literal-metacharacter and long-input tests pass. | Completed |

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
| D-11 | Completed | `server/routes/user.routes.js`, `server/controllers/user.controller.js`, `test/integration/marketplace.test.js` |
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
| D-24 | Completed | `server/models/auction.model.js`, `server/models/order.model.js`, `server/repositories/auction.repository.js`, `server/repositories/order.repository.js`, `server/services/auction.service.js`, `server/services/order.service.js`, `server/services/auction-maintenance.js`, `server/server.js`, `server/migrations/phase3/prepare-auction-settlement.js`, `client/order/Order.js`, integration tests |
| D-25 | Completed | `server/models/auction.model.js`, `server/models/bid.model.js`, `server/repositories/auction.repository.js`, `server/repositories/bid.repository.js`, `server/services/auction.service.js`, `server/services/auction-maintenance.js`, `server/controllers/bidding.controller.js`, `server/migrations/phase3/migrate-bids-to-collection.js`, integration tests |
| D-26 | Completed | `server/models/shop.model.js`, `server/models/product.model.js`, `server/models/auction.model.js`, `server/utils/image-storage.js`, `server/utils/image.service.js`, `server/migrations/phase3/migrate-images-to-disk.js`, integration tests |
| D-27 | Completed | `server/services/user.service.js`, `server/services/shop.service.js`, `server/services/product.service.js`, `server/services/auction.service.js`, resource repositories, integration tests |
| D-28 | Completed | `package.json`, `test/helpers/`, `test/integration/`, `test/architecture.test.js` |
| D-29 | Completed | `server/express.js`, `server/server.js`, `server/controllers/user.controller.js`, `server/integrations/payment.service.js`, app-injection tests |
| D-30 | Deferred | Out of scope: dependency/platform upgrade, not structural refactoring; recorded as future work. |
| D-31 | Completed | `server/errors/app-error.js`, `server/middleware/async-handler.js`, `server/middleware/error.middleware.js`, `server/services/auth.service.js`, `server/controllers/auth.controller.js` |
| D-32 | Completed | `client/auth/auth-helper.js`, client `api-*.js` modules |
| D-33 | Completed | `server/middleware/authorization.middleware.js`, order/user routes and controllers, `client/user/Profile.js` |
| D-34 | Completed | `server/services/product.service.js`, `test/integration/marketplace.test.js` |
| D-35 | Completed | `server/domain/ownership.js`, `server/domain/order-line.js`, `server/domain/charge.js`, `server/services/shop.service.js`, `server/services/product.service.js`, `server/services/order.service.js`, `server/services/user.service.js`, `test/integration/domain-rules.test.js` |

## D. Before-and-after comparison

| Area | Before | After |
|---|---|---|
| Controllers | Persistence, upload, payment, authorization, HTTP response | Resource controllers delegate persistence and business workflows to services; HTTP parsing/response concerns remain at controller edges |
| Service organization | No application service layer | Auction, auth, credential, user, shop, product, order, and payment services; repositories; pure rules in `server/domain/` |
| Coupling | Direct Mongoose, Stripe, formidable, and request-state dependencies | Resource services use repositories; payment and image infrastructure are isolated |
| Duplication | Repeated upload and authorization code | Shared image and authorization helpers |
| Error handling | Repeated try/catch blocks and inconsistent middleware | `asyncHandler`, `AppError`, and central error middleware; legacy auth/provider errors keep their specific responses |
| Authentication state | Duplicated auth lookup and inconsistent REST/socket trust | SPA `apiFetch` uses its `sessionStorage` Bearer token; same-origin requests may also use the HttpOnly `SameSite=Lax` cookie. State-changing routes accept cookie-only requests; no CSRF token or Origin validation is implemented. |
| User credentials | Credential hashing/legacy migration attached to the User model | `credential.service.js` handles bcrypt hashing, legacy verification, and rehash-on-login; the User model retains persistence and validation |
| Domain rules | Ownership, transition, and charge calculations embedded in middleware/services | Pure ownership, order-line status/cancellation, and charge-amount rules are unit-tested without a database |
| Testability | No tests | Jest/Supertest route integration and architecture tests with coverage reporting |
| Configuration | Single shared config with secrets/placeholders | Public and private server configs separated |
| Checkout/security | Client-driven stock and weak search/CORS/password hashing | Conditional stock reservation with compensation, allow-listed CORS, literal capped search, bcrypt migration |
| Module responsibilities | Catch-all express/bootstrap modules | App factory and server startup separated |
| Lifecycle | Connection errors could throw from an event callback; maintenance runs could overlap locally | `server/server.js` logs connection errors, stops the maintenance timer, closes/disconnects, and exits with code 1; the scheduler skips overlapping runs and settlement claims are atomic with a five-minute stale-claim timeout |

## E. Testing results

Final verification used Node v24.18.0 and npm 11.16.0:

- `npm ci`: completed. npm warned that the declared npm engine is 6.14.4 (runtime 11.16.0) and reported 86 dependency audit findings.
- `npm test`: passed, 6 Jest suites / 56 tests and 9 Node architecture tests.
- Jest coverage: 90.26% statements, 75.00% branches, 97.42% functions, and 92.57% lines across configured controllers, domain helpers, middleware, repositories, and services.
- `coverage/coverage-final.json` contains all three `server/domain/` files: `charge.js`, `order-line.js`, and `ownership.js`.
- `NODE_OPTIONS=--openssl-legacy-provider npm run build`: passed for client and server bundles. Webpack warns that the 591 KiB client bundle exceeds its 244 KiB recommendation.
- `node --check` passed for all five scripts in `server/migrations/phase3/`; `git diff --check` passed; `git status --short -- dist` reported no changes.
- Source review confirmed that the MongoDB `error` handler logs, stops maintenance, closes/disconnects, and exits with code 1; this process-shutdown path was not exercised against a live MongoDB failure.
- Source review confirmed that the maintenance scheduler skips overlapping runs. Concurrent repository claim tests and stale-claim recovery tests verify atomic claims and five-minute reclaim behavior.
- Controller review found no repeated `try/catch` plus `dbErrorHandler` blocks. The only controller catches are the two documented Socket.IO handling paths in `bidding.controller.js`.
- Production server imports of Mongoose are limited to models, repositories (none currently import it directly), migrations, and `server/server.js`. `test/helpers/db.js` also imports Mongoose solely to manage the in-memory test database.
- Integration tests use MongoDB via `mongodb-memory-server` and a fake payment gateway. Live production MongoDB, durable-volume behavior, CORS deployment configuration, and Stripe behavior are not verified.

## F. Remaining technical debt

- The cookie is `SameSite=Lax`, but state-changing routes accept cookie-only requests and there is no CSRF token or Origin check. Cross-site subresource/non-safe requests are normally withheld by modern browsers, but same-site sibling origins and non-browser scenarios are not independently guarded.
- Auction-close orders are deliberately unpaid and have no shipping address at creation. The order page labels these fields pending; no automatic charge or in-app details-submission flow is included, so fulfillment/payment follow-up is still required.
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
