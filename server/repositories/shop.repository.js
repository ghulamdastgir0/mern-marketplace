import Shop from '../models/shop.model'
import Product from '../models/product.model'
import { Order } from '../models/order.model'

const create = (values) => new Shop(values)
const findById = (id) => Shop.findById(id).populate('owner', '_id name').exec()
const findAll = () => Shop.find().exec()
const findByOwner = (ownerId) =>
  Shop.find({ owner: ownerId }).populate('owner', '_id name').exec()
const save = (shop) => shop.save()
const remove = (shop) => shop.remove()
const hasDependents = async (shopId) => {
  const [products, orders] = await Promise.all([
    Product.exists({ shop: shopId }),
    Order.exists({ 'products.shop': shopId })
  ])
  return Boolean(products || orders)
}

export {
  create,
  findById,
  findAll,
  findByOwner,
  save,
  remove,
  hasDependents
}
