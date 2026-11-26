import Auction from '../models/auction.model'

const placeBid = async (auctionId, bid) => {
  return Auction.findOneAndUpdate(
    {
      _id: auctionId,
      $or: [
        { 'bids.0.bid': { $lt: bid.bid } },
        { bids: { $eq: [] } }
      ]
    },
    { $push: { bids: { $each: [bid], $position: 0 } } },
    { new: true }
  )
    .populate('bids.bidder', '_id name')
    .populate('seller', '_id name')
    .exec()
}

export default { placeBid }
