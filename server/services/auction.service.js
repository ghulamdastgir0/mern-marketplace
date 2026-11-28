import * as auctionRepository from '../repositories/auction.repository'
import * as bidRepository from '../repositories/bid.repository'
import { createAuctionOrder } from './order.service'
import AppError from '../errors/app-error'
import extend from 'lodash/extend'
import pick from 'lodash/pick'
import { saveWithImage } from '../utils/image.service'

const AUCTION_FIELDS = [
  'itemName',
  'description',
  'startingBid',
  'bidStart',
  'bidEnd'
]

const PENDING_BID_STALE_MS = 5 * 60 * 1000

const getMatchedCount = (result) =>
  result && result.n !== undefined
    ? result.n
    : result && result.matchedCount

const removeOrphanedBid = async (bidId) => {
  try {
    await bidRepository.removePending(bidId)
  } catch (error) {
    console.error('Could not remove unreferenced pending bid:', error)
    throw new AppError(500, 'Could not clean up pending bid')
  }
}

const placeBid = async (auctionId, amount, bidderId) => {
  if (!Number.isFinite(amount) || amount <= 0 || !bidderId) return null

  const now = new Date()
  const pendingBid = await bidRepository.createPending({
    auction: auctionId,
    bidder: bidderId,
    bid: amount,
    time: now
  })
  let updatedAuction
  try {
    updatedAuction = await auctionRepository.placeBid(
      auctionId,
      amount,
      bidderId,
      pendingBid._id,
      now
    )
  } catch (error) {
    await removeOrphanedBid(pendingBid._id)
    throw error
  }

  if (!updatedAuction) {
    await removeOrphanedBid(pendingBid._id)
    return null
  }

  try {
    const result = await bidRepository.markAccepted(pendingBid._id)
    if (getMatchedCount(result) === 0) {
      console.error('Accepted bid remains pending for outbox reconciliation:', pendingBid._id)
    }
  } catch (error) {
    console.error('Accepted bid remains pending for outbox reconciliation:', error)
  }
  return updatedAuction
}

const reconcilePendingBids = async () => {
  const staleBefore = new Date(Date.now() - PENDING_BID_STALE_MS)
  const pendingBids = await bidRepository.findPending(staleBefore)
  for (const bid of pendingBids) {
    try {
      if (await bidRepository.hasAuctionReference(bid._id)) {
        await bidRepository.markAccepted(bid._id)
      } else {
        await bidRepository.removePending(bid._id)
      }
    } catch (error) {
      console.error('Could not reconcile pending bid:', bid._id, error)
    }
  }
  return pendingBids.length
}

const create = async (fields, seller, files) => {
  const auction = auctionRepository.create(pick(fields, AUCTION_FIELDS))
  auction.seller = seller
  return saveWithImage(auction, files, (entity) => auctionRepository.save(entity))
}

const update = async (auction, fields, files) => {
  if (await auctionRepository.hasBids(auction._id)) {
    const auctionFieldWasSubmitted = AUCTION_FIELDS
      .slice(2)
      .some((field) => Object.prototype.hasOwnProperty.call(fields, field))
    if (auctionFieldWasSubmitted) {
      throw new AppError(409, 'Cannot edit auction bid fields after bids exist')
    }
  }
  extend(auction, pick(fields, AUCTION_FIELDS))
  auction.updated = Date.now()
  return saveWithImage(auction, files, (entity) => auctionRepository.save(entity))
}

const settleExpiredAuctions = async (now = new Date()) => {
  const staleBefore = new Date(now.getTime() - 5 * 60 * 1000)
  const failedAuctionIds = []
  let settledCount = 0
  let auction = await auctionRepository.claimExpired(now, staleBefore, failedAuctionIds)

  while (auction) {
    try {
      if (!auction.highestBidder) {
        await auctionRepository.setSettlement(auction._id, 'no_winner')
      } else {
        const order = await createAuctionOrder(auction)
        await auctionRepository.setSettlement(
          auction._id,
          'settled',
          order._id
        )
      }
      settledCount += 1
    } catch (error) {
      console.error('Auction settlement failed:', error)
      failedAuctionIds.push(auction._id)
      try {
        await auctionRepository.setSettlement(auction._id, 'pending')
      } catch (resetError) {
        console.error('Could not release auction settlement claim:', resetError)
      }
    }

    auction = await auctionRepository.claimExpired(now, staleBefore, failedAuctionIds)
  }
  return settledCount
}

const findById = (id) => auctionRepository.findById(id)
const toPublicAuction = (auction) => {
  const result = auction.toObject()
  delete result.highestBid
  delete result.highestBidder
  delete result.settlementStatus
  delete result.settlementClaimedAt
  delete result.winningOrder
  return result
}
const listOpen = async () =>
  (await auctionRepository.findOpen(new Date())).map(toPublicAuction)
const listBySeller = async (sellerId) =>
  (await auctionRepository.findBySeller(sellerId)).map(toPublicAuction)
const listByBidder = async (bidderId) => {
  const ids = await bidRepository.findAuctionIdsByBidder(bidderId)
  return (await auctionRepository.findByIds(ids)).map(toPublicAuction)
}

const remove = async (auction) => {
  if (await auctionRepository.hasOrders(auction._id)) {
    throw new AppError(409, 'Cannot delete an auction linked to an order')
  }
  return auctionRepository.remove(auction)
}

export default {
  create,
  update,
  placeBid,
  reconcilePendingBids,
  settleExpiredAuctions,
  findById,
  toPublicAuction,
  listOpen,
  listBySeller,
  listByBidder,
  remove
}
