import Bid from '../models/bid.model'
import Auction from '../models/auction.model'

const createPending = (values) =>
  new Bid({ ...values, status: 'pending' }).save()
const markAccepted = (bidId) =>
  Bid.updateOne(
    { _id: bidId, status: 'pending' },
    { $set: { status: 'accepted' } }
  ).exec()
const removePending = (bidId) =>
  Bid.deleteOne({ _id: bidId, status: 'pending' }).exec()
const findPending = (staleBefore) =>
  Bid.find({ status: 'pending', time: { $lt: staleBefore } })
    .select('_id auction')
    .exec()
const hasAuctionReference = (bidId) => Auction.exists({ bids: bidId })
const findAuctionIdsByBidder = (bidderId) =>
  Bid.distinct('auction', { bidder: bidderId }).exec()

export {
  createPending,
  markAccepted,
  removePending,
  findPending,
  hasAuctionReference,
  findAuctionIdsByBidder
}
