import * as auctionRepository from '../repositories/auction.repository'
import * as bidRepository from '../repositories/bid.repository'
import { createAuctionOrder } from './order.service'
import AppError from '../errors/app-error'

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
  const pendingBids = await bidRepository.findPending()
  for (const bid of pendingBids) {
    if (await bidRepository.hasAuctionReference(bid._id)) {
      await bidRepository.markAccepted(bid._id)
    } else {
      await bidRepository.removePending(bid._id)
    }
  }
  return pendingBids.length
}

const settleExpiredAuctions = async (now = new Date()) => {
  const staleBefore = new Date(now.getTime() - 5 * 60 * 1000)
  let settledCount = 0
  let auction = await auctionRepository.claimExpired(now, staleBefore)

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
      try {
        await auctionRepository.setSettlement(auction._id, 'pending')
      } catch (resetError) {
        console.error('Could not release auction settlement claim:', resetError)
        throw resetError
      }
      throw error
    }

    auction = await auctionRepository.claimExpired(now, staleBefore)
  }
  return settledCount
}

const findById = (id) => auctionRepository.findById(id)
const listOpen = () => auctionRepository.findOpen(new Date())
const listBySeller = (sellerId) => auctionRepository.findBySeller(sellerId)
const listByBidder = async (bidderId) => {
  const ids = await bidRepository.findAuctionIdsByBidder(bidderId)
  return auctionRepository.findByIds(ids)
}

const remove = async (auction) => {
  if (await auctionRepository.hasOrders(auction._id)) {
    throw new AppError(409, 'Cannot delete an auction linked to an order')
  }
  return auctionRepository.remove(auction)
}

export default {
  placeBid,
  reconcilePendingBids,
  settleExpiredAuctions,
  findById,
  listOpen,
  listBySeller,
  listByBidder,
  remove
}
