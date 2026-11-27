import mongoose from 'mongoose'
const AuctionSchema = new mongoose.Schema({
  itemName: {
    type: String,
    trim: true,
    required: 'Item name is required'
  },
  description: {
    type: String,
    trim: true
  },
  image: {
    storageKey: String,
    data: Buffer,
    contentType: String
  },
  updated: Date,
  created: {
    type: Date,
    default: Date.now
  },
  bidStart: {
    type: Date,
    default: Date.now
  },
  bidEnd: {
    type: Date,
    required: "Auction end time is required"
  },
  seller: {
    type: mongoose.Schema.ObjectId, 
    ref: 'User'
  },
  startingBid: { type: Number, default: 0, min: 0 },
  highestBid: { type: Number, min: 0 },
  highestBidder: { type: mongoose.Schema.ObjectId, ref: 'User' },
  bids: [{ type: mongoose.Schema.ObjectId, ref: 'Bid' }],
  settlementStatus: {
    type: String,
    enum: ['pending', 'processing', 'settled', 'no_winner'],
    default: 'pending'
  },
  settlementClaimedAt: Date,
  winningOrder: { type: mongoose.Schema.ObjectId, ref: 'Order' }
})

export default mongoose.model('Auction', AuctionSchema)
