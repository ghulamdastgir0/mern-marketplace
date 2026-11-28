# Phase 3 migration and rollback order

Run the migrations in this order:

1. `normalize-model-fields.js` — normalize model fields and legacy values before the data migrations.
2. `migrate-bids-to-collection.js` — move embedded auction bids into the Bid collection.
3. `prepare-auction-settlement.js` — add settlement state and the unique auction-order index. Open auctions are marked `pending` and auctions already expired at migration start are marked `settled` so the worker will not create historical winner orders. Repeating the migration makes no additional changes.
4. `backfill-order-line-snapshots.js` — snapshot product names and prices onto persisted order lines.
5. `migrate-images-to-disk.js` — move stored image data to disk storage while preserving the legacy JSON shape.

Legacy auctions without `highestBid` must skip the current-high comparison until `migrate-bids-to-collection.js` and the bid backfill migration have populated the current highest bid. Running this migration against a database containing legacy auctions without `highestBid` must not reject or rewrite that auction based on a missing current high.

Use each migration's `--backup=<path>` option before applying changes. Keep the backup files until the rollout is verified. Use the matching `--rollback=<path>` option to restore the prior fields and data. Roll back in reverse order: order lines, settlement preparation, then bids. Settlement preparation also records whether it created the auction-order index so rollback can remove only that index.

Auction settlement remains disabled unless `AUCTION_SETTLEMENT_ENABLED=true`; enabling it after migration is an explicit operational decision.
