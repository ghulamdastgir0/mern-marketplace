import { Order, OrderLineSchema } from '../models/order.model'

const create = (values) => new Order(values).save()
const createForAuction = (values) =>
  Order.findOneAndUpdate(
    { auction: values.auction },
    { $setOnInsert: values },
    {
      upsert: true,
      new: true,
      runValidators: true,
      setDefaultsOnInsert: true
    }
  )
    .exec()
    .catch((error) => {
      if (error.code !== 11000) throw error
      return Order.findOne({ auction: values.auction }).exec()
    })
const findByShop = (shopId) =>
  Order.find({ 'products.shop': shopId })
    .populate({ path: 'products.product', select: '_id name price' })
    .populate({ path: 'products.shop', select: '_id name owner' })
    .sort('-created')
    .exec()
const findById = (id) =>
  Order.findById(id)
    .populate('products.product', 'name price')
    .populate('products.shop', 'name owner')
    .exec()
const findByUser = (userId) =>
  Order.find({ user: userId })
    .populate({ path: 'products.product', select: '_id name price' })
    .populate({ path: 'products.shop', select: '_id name owner' })
    .sort('-created')
    .exec()
const updateItemStatus = (cartItemId, shopId, status) =>
  Order.updateOne(
    {
      products: {
        $elemMatch: {
          _id: cartItemId,
          shop: shopId,
          status: { $ne: 'Cancelled' }
        }
      }
    },
    { $set: { 'products.$.status': status } },
    { runValidators: true }
  )
const cancelItem = (orderId, cartItemId, productId, shopId) =>
  Order.updateOne(
    {
      _id: orderId,
      products: {
        $elemMatch: {
          _id: cartItemId,
          product: productId,
          shop: shopId,
          status: { $ne: 'Cancelled' }
        }
      }
    },
    { $set: { 'products.$.status': 'Cancelled' } },
    { runValidators: true }
  )
const restoreItemStatus = (orderId, cartItemId, status) =>
  Order.updateOne(
    {
      _id: orderId,
      products: {
        $elemMatch: { _id: cartItemId, status: 'Cancelled' }
      }
    },
    { $set: { 'products.$.status': status } },
    { runValidators: true }
  )

const getStatusValues = () => OrderLineSchema.path('status').enumValues

export {
  create,
  createForAuction,
  findByShop,
  findById,
  findByUser,
  updateItemStatus,
  cancelItem,
  restoreItemStatus,
  getStatusValues
}
