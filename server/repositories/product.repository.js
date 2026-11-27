import Product from '../models/product.model'
import { Order } from '../models/order.model'

const create = (values) => new Product(values)
const findById = (id) =>
  Product.findById(id).populate('shop', '_id name').exec()
const findForCheckout = (productIds) =>
  Product.find({ _id: { $in: productIds } })
    .select('_id name price quantity shop')
    .exec()
const save = (product) => product.save()
const remove = (product) => product.remove()
const hasOrderLines = (productId) =>
  Order.exists({ 'products.product': productId })
const findByShop = (shopId) =>
  Product.find({ shop: shopId })
    .populate('shop', '_id name')
    .select('-image')
    .exec()
const findLatest = () =>
  Product.find({})
    .sort('-created')
    .limit(5)
    .populate('shop', '_id name')
    .exec()
const findRelated = (productId, category) =>
  Product.find({ _id: { $ne: productId }, category })
    .limit(5)
    .populate('shop', '_id name')
    .exec()
const findCategories = () => Product.distinct('category', {}).exec()
const search = (query) =>
  Product.find(query).populate('shop', '_id name').select('-image').exec()
const decreaseQuantity = (productId, quantity) =>
  Product.updateOne(
    { _id: productId, quantity: { $gte: quantity } },
    { $inc: { quantity: -quantity } }
  ).exec()
const increaseQuantity = (productId, quantity) =>
  Product.findByIdAndUpdate(
    productId,
    { $inc: { quantity } },
    { new: true }
  ).exec()

export {
  create,
  findById,
  findForCheckout,
  save,
  remove,
  hasOrderLines,
  findByShop,
  findLatest,
  findRelated,
  findCategories,
  search,
  decreaseQuantity,
  increaseQuantity
}
