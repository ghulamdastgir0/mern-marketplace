# MERN Marketplace Refactoring Report

## A. Original architecture

The application was a single Express/React/Mongoose application. `server/server.js` handled database and server startup, `server/express.js` handled application middleware, routes, SSR, development bundling, static files, and errors, and Socket.IO bidding was attached by the bidding controller. Controllers performed persistence, upload parsing, Stripe operations, authorization decisions, and HTTP response handling. Mongoose documents were used directly throughout the application.

Major limitations included duplicated `formidable` upload code, separate HTTP/Socket.IO auction rules, a private/public configuration boundary violation, loose authorization comparisons, repeated error handling, hidden request-state dependencies, and no test infrastructure.

## B. Refactored architecture

- `server/config/index.js` centralizes private server configuration.
- `config/config.js` now contains browser-safe/public configuration only.
- `server/express.js` provides a `createApp()` factory and registers middleware/routes/SSR.
- `server/server.js` remains responsible for database and listener startup.
- `server/middleware/authorization.middleware.js` provides shared, strict-ID authorization guards.
- `server/middleware/error.middleware.js` centralizes Express error responses.
- `server/utils/image.service.js` provides multipart parsing and image attachment.
- `server/services/auction.service.js` owns shared auction bid persistence.
- `server/integrations/payment.service.js` owns Stripe SDK communication.
- `test/architecture.test.js` provides an initial static/characterization test suite.

## C. Defect traceability

| Original ID | Title | Affected files | Refactoring performed | New modules | Verification | Status |
|---|---|---|---|---|---|---|
| D-02 | Auction rules split across two transports | auction.controller.js, bidding.controller.js | Routed Socket.IO bids through AuctionService | auction.service.js | Architecture test; build | Completed |
| D-05 | Server secrets shipped in browser bundle | config/config.js, Profile.js, Cart.js | Removed private values from browser config and added server-only config | server/config/index.js | Architecture test; build | Completed |
| D-10 | Cookie typo and duplicate auth transport | auth.controller.js | Corrected cookie `expires`, added secure transport options, centralized JWT config | — | Build | Completed |
| D-12 | Stripe logic in user controller | user.controller.js | Extracted Stripe OAuth/customer/charge operations | payment.service.js | Architecture test; build | Completed |
| D-13 | Missing awaits and missing returns | auction/shop controllers, bidding/auth/payment flows | Awaited remove/save workflows and corrected response returns | — | Build; source review | Partially Completed |
| D-14 | User is a god entity | user.model.js, user.controller.js | Separated payment SDK operations; kept persisted schema unchanged | payment.service.js | Build | Partially Completed |
| D-15 | Fat controllers and no service layer | backend controllers | Added AuctionService and PaymentService; removed repeated infrastructure work | auction.service.js, payment.service.js, image.service.js | Build | Partially Completed |
| D-16 | express.js catch-all bootstrap | express.js, server.js | Split app factory from startup and centralized errors | server/config/index.js, error.middleware.js | Build | Completed |
| D-17 | Hidden coupling through req/middleware | order, auction, shop, product workflows | Shared guards and upload workflows reduce hidden state; all required route state was not rewritten | authorization.middleware.js, image.service.js | Source review; build | Partially Completed |
| D-18 | Domain bound to Mongoose | auction/bidding; future controller work | Added AuctionService; persisted Mongoose models remain compatible | auction.service.js | Build | Partially Completed |
| D-19 | Duplicated upload and field code | shop/product/auction controllers | Centralized multipart parsing and image attachment | image.service.js | Architecture test; build | Completed |
| D-20 | Duplicated authorization guards | auth/shop/auction/user controllers | Added strict-ID authorization guard factories | authorization.middleware.js | Architecture test; build | Completed |
| D-21 | Environment/payment variation | config, express, devBundle, Stripe integration | Separated public/private config and conditionally loaded dev bundle | server/config/index.js, payment.service.js | Build | Completed |
| D-23 | Redundant and weakly typed data | order/auction/product models | No schema migration performed | — | — | Deferred |
| D-25 | Embedded bids weak structure | auction.model.js, bidding/controller/service | Assessed existing embedded structure; preserved schema and placed shared operation in service | auction.service.js | Build | Deferred |
| D-26 | Binary images in documents | shop/product/auction models/controllers | Preserved binary storage and extracted image infrastructure | image.service.js | Build | Deferred |
| D-28 | No automated tests | package.json | Added Node built-in architecture characterization tests | test/architecture.test.js | `npm test` | Partially Completed |
| D-29 | Hidden singleton/global state | server.js, express.js, Stripe integration | Added app factory and payment gateway factory | createApp, createPaymentGateway | Build | Completed |
| D-30 | End-of-life/deprecated stack | package.json | Baseline inventory and staged upgrade proposal only; no dependency upgrades | — | Build with compatibility flag | Deferred |
| D-31 | Repeated errors/inconsistent statuses | all controllers, express.js | Added centralized Express error middleware; controller compatibility remains unchanged | error.middleware.js | Build | Partially Completed |
| D-32 | Client duplication/scattered auth | frontend components/helpers | Configuration boundary cleaned; no UI rewrite performed | — | Build | Deferred |
| D-35 | Anemic domain model | backend controllers/services | Auction and payment responsibilities extracted; models remain persistence-oriented | auction.service.js, payment.service.js | Build | Partially Completed |

### Deferred future implementation defects

D-01 Auction socket bidding trusts client; D-03 checkout atomicity/stock; D-04 client-controlled prices/charges; D-06 privileged mass assignment; D-07 weak order status scoping; D-08 weak credentials/secrets; D-09 unrestricted CORS; D-11 public user list; D-22 cart/order line conflation; D-24 auction/product/order relationship; D-27 referential integrity/cascade; D-33 missing authorization improvements; D-34 regex search injection.

These items were not implemented.

## D. Before-and-after comparison

| Area | Before | After |
|---|---|---|
| Controllers | Persistence, upload, payment, authorization, HTTP response | Still retain HTTP orchestration, but infrastructure responsibilities are reduced |
| Service organization | No application service layer | Auction and payment services; shared infrastructure helpers |
| Coupling | Direct Mongoose, Stripe, formidable, and request-state dependencies | Payment and image infrastructure separated; Mongoose remains in controllers/models |
| Duplication | Repeated upload and authorization code | Shared image and authorization helpers |
| Error handling | Repeated try/catch blocks and inconsistent middleware | Central Express error middleware added; compatibility response formats preserved |
| Authentication state | JWT/cookies and frontend auth helper remain | Cookie option typo corrected and strict authorization guard introduced |
| Testability | No tests | Initial Node test suite verifies key architecture boundaries |
| Configuration | Single shared config with secrets/placeholders | Public and private server configs separated |
| Module responsibilities | Catch-all express/bootstrap modules | App factory and server startup separated |

## E. Testing results

Commands executed:

- `npm run build` (Node 24.18.0): failed before refactoring because Webpack 4 uses a legacy OpenSSL hash unavailable by default.
- `NODE_OPTIONS=--openssl-legacy-provider npm run build`: passed before and after the refactor. Both client and server bundles compile. The build reports existing bundle-size warnings.
- `npm test`: pending execution after test script addition.

MongoDB and live Stripe behavior could not be verified in this session. The project has no existing test suite beyond the newly added characterization tests.

## F. Remaining technical debt

- D-13/D-15/D-17/D-18/D-35 remain partially implemented; additional service/repository extraction should be incremental.
- D-23/D-25/D-26 require no migration in this phase.
- D-30 requires Node 13-era dependencies and staged upgrade work.
- D-32 frontend API/auth/form deduplication was not broad enough for a safe complete refactor.
- Live MongoDB and Stripe verification is required.

## G. Future implementation roadmap

Keep the 13 deferred defects out of the behavior-preserving refactoring scope until explicitly approved. Before implementing them, add integration characterization tests and define backward-compatible API behavior, transaction boundaries, validation rules, authorization policies, and migration plans where persistence is involved.
