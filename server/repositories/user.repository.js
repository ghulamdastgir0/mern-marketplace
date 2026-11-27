import User from '../models/user.model'
import Shop from '../models/shop.model'
import Auction from '../models/auction.model'
import Bid from '../models/bid.model'
import { Order } from '../models/order.model'

const create = (values) => new User(values)
const findById = (id) => User.findById(id).exec()
const findByEmail = (email) => User.findOne({ email }).exec()
const findPublicProfiles = () => User.find().select('_id name created').exec()
const save = (user) => user.save()
const remove = (user) => user.remove()
const hasDependents = async (userId) => {
  const [shops, auctions, orders, bids] = await Promise.all([
    Shop.exists({ owner: userId }),
    Auction.exists({ seller: userId }),
    Order.exists({ user: userId }),
    Bid.exists({ bidder: userId })
  ])
  return Boolean(shops || auctions || orders || bids)
}
const updateStripeCustomer = (id, customerId) =>
  User.updateOne(
    { _id: id },
    { $set: { stripe_customer: customerId } }
  ).exec()

export {
  create,
  findById,
  findByEmail,
  findPublicProfiles,
  save,
  remove,
  hasDependents,
  updateStripeCustomer
}
