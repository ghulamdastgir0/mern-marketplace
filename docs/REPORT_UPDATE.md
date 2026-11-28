# Report Update

## Corrected status table

| Defect | Status | Evidence |
|---|---|---|
| D-01 | Completed | Server-derived socket bidder/time and rejection tests |
| D-02 | Completed | Auction socket/bidding controller delegates to auction service |
| D-03 | Completed | Stock compensation and cancellation tests |
| D-04 | Completed | Saved-line charge amount and Stripe owner checks |
| D-05 | Completed | Browser/server config boundary and build checks |
| D-06 | Completed | Field allow-list tests |
| D-07 | Completed | Shop-scoped status validation; Cancelled blocked; no transition machine |
| D-08 | Completed | JWT/cookie/bcrypt/legacy migration tests |
| D-09 | Completed | CORS allow-list tests |
| D-10 | Completed | Bearer-only REST authentication |
| D-11/D-33 | Partially completed | Private surfaces protected; public-profile cross-user reads and public auction bidder route remain |
| D-22 | Completed | Order-line snapshots and backfill migration |
| D-23 | Completed | Model validation and normalization migration |
| D-24 | Completed | Opt-in settlement and maintenance tests |
| D-25 | Completed | Separate Bid collection and public shape reconstruction |
| D-26 | Completed | Disk image storage and migration |
| D-27 | Completed for checked dependents | User/shop/product/auction order checks; Bid rows and image files remain |
| D-28 | Completed | Jest and architecture suites executed |
| D-29 | Completed | App-factory payment injection |
| D-30 | Deferred | Dependency/platform upgrade work |
| D-31 | Completed | Central error handling and auth errors |
| D-32 | Completed | Shared apiFetch and Bearer 401 handling |
| D-34 | Completed | Regex escaping and length cap |
| D-35 | Completed | Ownership/order-line/charge domain rules |
| D-36 / Added exception | Completed | Auction bid-field edits return 409 after bids exist |
| Added exception: Bearer regression fix | Completed | SPA sends `{ token }` as `Authorization: Bearer <token>` |
| Added exception: reconciliation gate | Completed | Pending-bid reconciliation runs with settlement off |

## Corrected architecture text

The auction controller delegates auction workflows to `auctionService`; it no longer imports Mongoose models and does not directly persist auction documents. The service uses auction repositories, and Socket.IO bidding is also routed through `auctionService.placeBid`. The controller-to-model edge and controller direct-persistence edge do not exist.

## Before/after snippets

**Service layer**

Before:
```js
// Controller directly loaded and saved Mongoose documents.
```

After:
```js
const auction = await auctionService.read(id)
const updated = await auctionService.update(auction, fields, files)
```

**Repository**

Before:
```js
Auction.findById(id)
Auction.findOneAndUpdate(...)
```

After:
```js
auctionRepository.findById(id)
auctionRepository.save(auction)
auctionRepository.hasBids(id)
```

**Payment gateway adapter**

Before:
```js
const stripe = require('stripe')(config.stripe_test_secret_key)
```

After:
```js
createApp({ paymentGateway })
// paymentGateway encapsulates Stripe SDK calls outside controllers.
```

**Atomic bid update**

Before:
```js
auction.bids.push(clientBid)
auction.save()
```

After:
```js
const updatedAuction = await auctionRepository.atomicPlaceBid(
  auctionId,
  bidderId,
  amount,
  now
)
```

**Order-line snapshots**

Before:
```js
products: [{ product: productId, shop: shopId, quantity }]
```

After:
```js
products: [{
  product: productId,
  shop: shopId,
  quantity,
  productName: product.name,
  unitPrice: product.price
}]
```

**Bearer fix**

Before:
```js
// Stored session: { token, user }
headers.Authorization = `Bearer ${credentials.t}`
```

After:
```js
if (credentials && credentials.token) {
  headers.Authorization = `Bearer ${credentials.token}`
}
```

## Behavior preserved vs deliberately changed

**Preserved:** routes and socket event names, public response shapes, cancellation URL, image JSON shape and photo URLs, multipart compatibility, and Bearer-only REST authentication.

**Deliberately changed:** server-derived socket identity/time, saved-order charge prices, field allow-lists, CORS allow-list, secure credential handling, separate bids, opt-in settlement, and 409 rejection for bid-field edits after bids exist. A no-security-bypass policy remains in force.

## Verification

Run on 2026-11-28:

- `node --check` for all `server/migrations/phase3/*.js`: passed.
- `node --test test/architecture.test.js`: 12/12 passed.
- `npx jest --coverage --runInBand`: 7 suites / 71 tests passed; coverage 91.27% statements, 75.93% branches, 97.54% functions, 93.55% lines. Coverage covers server controllers, middleware, repositories, services, domain only; utils, integrations, config, errors, models, and migrations are excluded.
- `NODE_OPTIONS=--openssl-legacy-provider npm run build`: passed.
- Phase3 migration scratch checks: prepare applied open/expired statuses and was idempotent; other phase3 scripts passed dry-run.

## Known limitations

Repeat Stripe charges are possible because there is no idempotency key or paid state. Image Content-Type is client-controlled and served from the app origin. Unexpected database/provider errors become HTTP 400 with raw messages. Auction deletion leaves Bid rows and image files. The auction-bidder list and public-profile read surfaces retain their original/public authorization limitations. The default JWT secret applies outside production. There is no rate limiting, category query operators are unsanitized and untested.

## Task distribution template

| Member | Phase | Tasks | Files |
|---|---|---|---|
|  |  |  |  |
