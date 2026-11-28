const fs = require('fs')
const path = require('path')
const mongoose = require('mongoose')
const { getInitialSettlementStatus } = require('./settlement-status')

const getArgument = (name) => {
  const prefix = `${name}=`
  const argument = process.argv.find((value) => value.startsWith(prefix))
  return argument && argument.slice(prefix.length)
}

const mongoUri = process.env.MONGODB_URI ||
  process.env.MONGO_HOST ||
  `mongodb://${process.env.IP || 'localhost'}:${process.env.MONGO_PORT || '27017'}/mernproject`
const backupPath = getArgument('--backup')
const rollbackPath = getArgument('--rollback')
const applyChanges = process.argv.includes('--apply')
const indexName = 'auction_1'

const run = async () => {
  if (applyChanges && (!backupPath || rollbackPath)) {
    throw new Error('--backup=<path> is required for --apply; do not combine with --rollback')
  }
  if (rollbackPath && applyChanges) {
    throw new Error('Use --rollback=<path> on its own')
  }
  await mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  })

  const database = mongoose.connection.db
  const auctions = database.collection('auctions')
  const orders = database.collection('orders')

  if (rollbackPath) {
    const backup = JSON.parse(fs.readFileSync(path.resolve(rollbackPath), 'utf8'))
    for (const auction of backup.auctions) {
      const id = new mongoose.Types.ObjectId(auction._id)
      const set = {}
      const unset = {}
      if (auction.settlementStatus === undefined) {
        unset.settlementStatus = ''
      } else {
        set.settlementStatus = auction.settlementStatus
      }
      if (auction.settlementClaimedAt) {
        set.settlementClaimedAt = new Date(auction.settlementClaimedAt)
      } else {
        unset.settlementClaimedAt = ''
      }
      if (auction.winningOrder) {
        set.winningOrder = new mongoose.Types.ObjectId(auction.winningOrder)
      } else {
        unset.winningOrder = ''
      }
      const update = {}
      if (Object.keys(set).length) update.$set = set
      if (Object.keys(unset).length) update.$unset = unset
      await auctions.updateOne({ _id: id }, update)
    }
    if (backup.createdOrderIndex) {
      await orders.dropIndex(indexName)
    }
    console.log(JSON.stringify({
      mode: 'rollback',
      auctionsRestored: backup.auctions.length,
      orderIndexRemoved: backup.createdOrderIndex
    }, null, 2))
    return
  }

  const migrationStartedAt = new Date()
  const missingStatus = await auctions.find({
    settlementStatus: { $exists: false }
  }).toArray()
  const pendingStatusOpen = await auctions.find({
    bidEnd: { $gt: migrationStartedAt },
    settlementStatus: { $exists: false }
  }).toArray()
  const expiredStatusNeedingSettlement = await auctions.find({
    bidEnd: { $lte: migrationStartedAt },
    settlementStatus: { $in: [null, 'pending', 'processing'] }
  }).toArray()
  const statusChangesById = new Map()
  pendingStatusOpen.forEach((auction) => statusChangesById.set(String(auction._id), auction))
  expiredStatusNeedingSettlement.forEach((auction) => {
    statusChangesById.set(String(auction._id), auction)
  })
  const statusChanges = Array.from(statusChangesById.values())
  const orderCollectionExists = await database.listCollections({
    name: 'orders'
  }).hasNext()
  const existingIndexes = orderCollectionExists
    ? await orders.listIndexes().toArray()
    : []
  const auctionIndex = existingIndexes.find((index) => index.name === indexName)
  const hasAuctionIndex = Boolean(auctionIndex)
  if (
    auctionIndex &&
    (
      auctionIndex.key.auction !== 1 ||
      !auctionIndex.unique ||
      !auctionIndex.sparse
    )
  ) {
    throw new Error('Existing auction_1 index is not unique and sparse')
  }

  if (applyChanges) {
    fs.writeFileSync(
      path.resolve(backupPath),
      JSON.stringify({
        createdAt: new Date().toISOString(),
        createdOrderIndex: !hasAuctionIndex,
        auctions: statusChanges.map((auction) => ({
          _id: String(auction._id),
          settlementStatus: auction.settlementStatus,
          settlementClaimedAt: auction.settlementClaimedAt,
          winningOrder: auction.winningOrder && String(auction.winningOrder)
        }))
      }, null, 2),
      'utf8'
    )
    if (!hasAuctionIndex) {
      await orders.createIndex({ auction: 1 }, { unique: true, sparse: true })
    }
    if (pendingStatusOpen.length) {
      await auctions.updateMany(
        {
          _id: { $in: pendingStatusOpen.map((auction) => auction._id) },
          settlementStatus: { $exists: false },
          bidEnd: { $gt: migrationStartedAt }
        },
        { $set: { settlementStatus: 'pending' } }
      )
    }
    if (expiredStatusNeedingSettlement.length) {
      await auctions.updateMany(
        {
          _id: { $in: expiredStatusNeedingSettlement.map((auction) => auction._id) },
          bidEnd: { $lte: migrationStartedAt },
          settlementStatus: { $in: [null, 'pending', 'processing'] }
        },
        {
          $set: { settlementStatus: 'settled' },
          $unset: { settlementClaimedAt: '' }
        }
      )
    }
  }

  const alreadyExpired = expiredStatusNeedingSettlement.length
  console.log(JSON.stringify({
    mode: applyChanges ? 'apply' : 'dry-run',
    auctionsNeedingStatus: statusChanges.length,
    expiredAuctionsToMarkSettled: alreadyExpired,
    auctionOrderIndexExists: hasAuctionIndex || applyChanges
  }, null, 2))
}

run()
  .catch((error) => {
    console.error('Auction-settlement migration failed:', error)
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
