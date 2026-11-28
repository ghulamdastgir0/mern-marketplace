import Auction from '../models/auction.model'
import { Order } from '../models/order.model'
import Bid from '../models/bid.model'

const populateAuction = (query) =>
  query
    .populate('seller', '_id name')
    .populate({
      path: 'bids',
      select: 'bid bidder time',
      populate: { path: 'bidder', select: '_id name' }
    })

const placeBid = (auctionId, amount, bidderId, bidId, now) =>
  Auction.findOneAndUpdate(
    {
      _id: auctionId,
      bidStart: { $lte: now },
      bidEnd: { $gt: now },
      seller: { $ne: bidderId },
      startingBid: { $lt: amount },
      $or: [
        { highestBid: { $lt: amount } },
        { highestBid: { $exists: false } }
      ],
      bids: { $ne: bidId }
    },
    {
      $set: { highestBid: amount, highestBidder: bidderId },
      $push: { bids: { $each: [bidId], $position: 0 } }
    },
    { new: true }
  )
    .populate('seller', '_id name')
    .populate({
      path: 'bids',
      select: 'bid bidder time',
      populate: { path: 'bidder', select: '_id name' }
    })
    .exec()

const findById = (id) => populateAuction(Auction.findById(id)).exec()
const findOpen = (now) =>
  populateAuction(Auction.find({ bidEnd: { $gt: now } }).sort('bidStart')).exec()
const findBySeller = (sellerId) =>
  populateAuction(Auction.find({ seller: sellerId })).exec()
const findByIds = (ids) =>
  populateAuction(Auction.find({ _id: { $in: ids } })).exec()
const create = (values) => new Auction(values)
const save = (auction) => auction.save()
const hasBids = async (auctionId) => {
  const [auction, bid] = await Promise.all([
    Auction.exists({ _id: auctionId, bids: { $exists: true, $ne: [] } }),
    Bid.exists({ auction: auctionId })
  ])
  return Boolean(auction || bid)
}
const remove = (auction) => auction.remove()
const hasOrders = (auctionId) => Order.exists({ auction: auctionId })
const claimExpired = (now, staleBefore, excludedIds = []) =>
  Auction.findOneAndUpdate(
    {
      ...(excludedIds.length ? { _id: { $nin: excludedIds } } : {}),
      bidEnd: { $lte: now },
      $or: [
        { settlementStatus: { $in: ['pending', null] } },
        {
          settlementStatus: 'processing',
          $or: [
            { settlementClaimedAt: { $lte: staleBefore } },
            { settlementClaimedAt: { $exists: false } }
          ]
        }
      ]
    },
    {
      $set: {
        settlementStatus: 'processing',
        settlementClaimedAt: now
      }
    },
    { new: true }
  )
    .populate('highestBidder', '_id name email')
    .exec()
const setSettlement = (auctionId, status, orderId) =>
  Auction.updateOne(
    { _id: auctionId, settlementStatus: 'processing' },
    {
      $set: {
        settlementStatus: status,
        ...(orderId ? { winningOrder: orderId } : {})
      },
      $unset: { settlementClaimedAt: '' }
    }
  ).exec()

export {
  placeBid,
  findById,
  findOpen,
  findBySeller,
  findByIds,
  create,
  save,
  hasBids,
  remove,
  hasOrders,
  claimExpired,
  setSettlement
}
