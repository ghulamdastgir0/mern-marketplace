import mongoose from 'mongoose'

const BidSchema = new mongoose.Schema({
  auction: {
    type: mongoose.Schema.ObjectId,
    ref: 'Auction',
    required: 'Auction is required',
    index: true
  },
  bidder: {
    type: mongoose.Schema.ObjectId,
    ref: 'User',
    required: 'Bidder is required'
  },
  bid: {
    type: Number,
    min: 0,
    required: 'Bid amount is required'
  },
  time: {
    type: Date,
    required: 'Bid time is required'
  },
  status: {
    type: String,
    enum: ['pending', 'accepted'],
    default: 'pending'
  },
  legacyBidId: String
})

BidSchema.index(
  { auction: 1, legacyBidId: 1 },
  { unique: true, partialFilterExpression: { legacyBidId: { $type: 'string' } } }
)

export default mongoose.model('Bid', BidSchema)
