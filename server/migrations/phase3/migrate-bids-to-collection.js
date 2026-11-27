const fs = require('fs')
const path = require('path')
const mongoose = require('mongoose')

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

const isObjectId = (value) => value && value._bsontype === 'ObjectID'

const run = async () => {
  if (applyChanges && (!backupPath || rollbackPath)) {
    throw new Error('--backup=<path> is required for --apply; do not combine with --rollback')
  }
  await mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  })

  const database = mongoose.connection.db
  const auctions = database.collection('auctions')
  const bids = database.collection('bids')

  if (rollbackPath) {
    const backup = JSON.parse(
      fs.readFileSync(path.resolve(rollbackPath), 'utf8')
    )
    for (const auction of backup.auctions) {
      const auctionId = new mongoose.Types.ObjectId(auction._id)
      const embeddedBids = auction.bids.map((bid) => ({
        ...(bid._id ? { _id: new mongoose.Types.ObjectId(bid._id) } : {}),
        bidder: new mongoose.Types.ObjectId(bid.bidder),
        bid: Number(bid.bid),
        time: new Date(bid.time)
      }))
      const set = { bids: embeddedBids }
      const unset = {}
      if (auction.highestBid !== undefined) {
        set.highestBid = auction.highestBid
      } else {
        unset.highestBid = ''
      }
      if (auction.highestBidder) {
        set.highestBidder = new mongoose.Types.ObjectId(auction.highestBidder)
      } else {
        unset.highestBidder = ''
      }
      const update = { $set: set }
      if (Object.keys(unset).length) update.$unset = unset
      await auctions.updateOne({ _id: auctionId }, update)
      await bids.deleteMany({
        auction: auctionId,
        legacyBidId: { $in: auction.legacyBidIds }
      })
    }
    console.log(JSON.stringify({
      mode: 'rollback',
      auctionsRestored: backup.auctions.length
    }, null, 2))
    return
  }

  const documents = await auctions.find({ bids: { $type: 'array' } }).toArray()
  const pending = []
  const unresolved = []
  for (const auction of documents) {
    if (!auction.bids.length || auction.bids.every(isObjectId)) continue
    const preparedBids = auction.bids.map((bid, index) => {
      const time = new Date(bid.time)
      const amount = Number(bid.bid)
      if (
        !bid.bidder ||
        !Number.isFinite(amount) ||
        amount < 0 ||
        !Number.isFinite(time.getTime())
      ) {
        unresolved.push({
          auctionId: String(auction._id),
          bidIndex: index
        })
        return null
      }
      return {
        legacyBidId: String(bid._id || `${auction._id}:${index}`),
        bidder: bid.bidder,
        bid: amount,
        time
      }
    })
    if (preparedBids.every(Boolean)) {
      pending.push({ auction, bids: preparedBids })
    }
  }

  if (applyChanges && unresolved.length) {
    throw new Error(
      'Resolve invalid embedded bids before applying the migration'
    )
  }
  if (applyChanges) {
    fs.writeFileSync(
      path.resolve(backupPath),
      JSON.stringify({
        createdAt: new Date().toISOString(),
        auctions: pending.map(({ auction }) => ({
          _id: auction._id,
          bids: auction.bids,
          legacyBidIds: auction.bids.map((bid, index) =>
            String(bid._id || `${auction._id}:${index}`)
          ),
          highestBid: auction.highestBid,
          highestBidder: auction.highestBidder
        }))
      }, null, 2),
      'utf8'
    )
    await bids.createIndex(
      { auction: 1, legacyBidId: 1 },
      {
        unique: true,
        partialFilterExpression: { legacyBidId: { $type: 'string' } }
      }
    )
  }

  let migrated = 0
  for (const { auction, bids: auctionBids } of pending) {
    const bidIds = []
    for (const bid of auctionBids) {
      let existing = await bids.findOne({
        auction: auction._id,
        legacyBidId: bid.legacyBidId
      })
      if (!existing && applyChanges) {
        const inserted = await bids.insertOne({
          auction: auction._id,
          bidder: bid.bidder,
          bid: bid.bid,
          time: bid.time,
          status: 'accepted',
          legacyBidId: bid.legacyBidId
        })
        existing = { _id: inserted.insertedId }
      }
      if (existing) bidIds.push(existing._id)
    }

    if (applyChanges) {
      await auctions.updateOne(
        { _id: auction._id },
        {
          $set: {
            bids: bidIds,
            highestBid: auctionBids[0].bid,
            highestBidder: auctionBids[0].bidder
          }
        }
      )
    }
    migrated += 1
  }

  console.log(JSON.stringify({
    mode: applyChanges ? 'apply' : 'dry-run',
    auctionsScanned: documents.length,
    auctionsMigrated: applyChanges ? migrated : 0,
    invalidBids: unresolved
  }, null, 2))
  if (unresolved.length) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Bid collection migration failed:', error)
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
