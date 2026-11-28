import * as orderRepository from '../repositories/order.repository'
import * as productRepository from '../repositories/product.repository'
import AppError from '../errors/app-error'
import {
  allowsOrderLineStatusTransition,
  canCancelOrderLine
} from '../domain/order-line'

const getMatchedCount = (result) => {
  const count = result && result.n !== undefined
    ? result.n
    : result && result.matchedCount
  return typeof count === 'number' ? count : 0
}

const rollbackStock = async (changes) => {
  let rollbackFailed = false
  for (const change of changes.reverse()) {
    try {
      const restored = await productRepository.increaseQuantity(
        change.productId,
        change.quantity
      )
      if (!restored) throw new Error('Product was not found during stock rollback')
    } catch (error) {
      console.error('Checkout stock rollback failed:', error)
      rollbackFailed = true
    }
  }
  if (rollbackFailed) {
    throw new AppError(500, 'Could not restore stock after checkout failure')
  }
}

const create = async (order, user) => {
  if (!order || !Array.isArray(order.products) || order.products.length === 0) {
    throw new AppError(400, 'Order products are required')
  }
  const requestedQuantities = new Map()
  order.products.forEach((item) => {
    if (!item || !item.product) {
      throw new AppError(400, 'Invalid order product')
    }
    const productId = item.product && item.product._id
      ? item.product._id
      : item.product
    const quantity = Number(item.quantity)
    if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
      throw new AppError(400, 'Invalid product quantity')
    }
    const key = String(productId)
    const existing = requestedQuantities.get(key)
    requestedQuantities.set(key, {
      productId,
      quantity: quantity + (existing ? existing.quantity : 0)
    })
  })

  const products = await productRepository.findForCheckout(
    Array.from(requestedQuantities.values()).map(({ productId }) => productId)
  )
  const productsById = new Map(
    products.map((product) => [String(product._id), product])
  )
  const orderLines = order.products.map((item) => {
    const productId = item.product && item.product._id
      ? item.product._id
      : item.product
    const product = productsById.get(String(productId))
    if (!product) throw new AppError(400, 'Product not found')
    const requestedShopId = item.shop && item.shop._id ? item.shop._id : item.shop
    if (String(requestedShopId) !== String(product.shop)) {
      throw new AppError(400, 'Order item does not belong to this shop')
    }
    return {
      product: product._id,
      productName: product.name,
      unitPrice: product.price,
      quantity: Number(item.quantity),
      shop: product.shop
    }
  })

  const changes = []
  try {
    for (const requested of requestedQuantities.values()) {
      const result = await productRepository.decreaseQuantity(
        requested.productId,
        requested.quantity
      )
      if (getMatchedCount(result) === 0) {
        throw new AppError(400, 'Insufficient stock for product')
      }
      changes.push(requested)
    }
  } catch (error) {
    await rollbackStock(changes)
    throw error
  }

  try {
    return await orderRepository.create({
      products: orderLines,
      customer_name: order.customer_name,
      customer_email: order.customer_email,
      delivery_address: order.delivery_address,
      payment_id: order.payment_id,
      user
    })
  } catch (error) {
    await rollbackStock(changes)
    throw error
  }
}

const createAuctionOrder = (auction) => {
  const winner = auction.highestBidder
  const winnerId = winner && winner._id ? winner._id : winner
  const amount = Number(auction.highestBid)
  if (
    !winnerId ||
    !winner ||
    typeof winner.name !== 'string' ||
    !winner.name.trim() ||
    typeof winner.email !== 'string' ||
    !Number.isFinite(amount) ||
    amount < 0
  ) {
    throw new AppError(409, 'Auction winner details are unavailable')
  }

  return orderRepository.createForAuction({
    auction: auction._id,
    products: [{
      productName: auction.itemName,
      unitPrice: amount,
      quantity: 1
    }],
    customer_name: winner.name,
    customer_email: winner.email,
    user: winnerId,
    payment_status: 'pending'
  })
}

const findByShop = async (shopId) =>
  (await orderRepository.findByShop(shopId)).map(toPublicOrder)
const findByUser = async (userId) =>
  (await orderRepository.findByUser(userId)).map((order) =>
    toPublicOrder(order, { populateProduct: false })
  )

const updateStatus = async (shopId, cartItemId, status) => {
  const validStatuses = orderRepository.getStatusValues()
  if (!validStatuses.includes(status)) {
    throw new AppError(400, 'Invalid order status')
  }
  if (!allowsOrderLineStatusTransition(null, status, validStatuses)) {
    throw new AppError(400, 'Use the cancellation route to cancel an order item')
  }

  const result = await orderRepository.updateItemStatus(
    cartItemId,
    shopId,
    status
  )
  if (getMatchedCount(result) === 0) {
    throw new AppError(404, 'Order item not found')
  }
  return result
}

const cancelItem = async (cartItemId, shop, product) => {
  const order = await orderRepository.findByCartItemId(cartItemId)
  if (!order) throw new AppError(404, 'Order item not found')
  const item = order.products.find((candidate) =>
    String(candidate._id) === String(cartItemId)
  )
  const itemProductId = item && item.product && item.product._id
    ? item.product._id
    : item && item.product
  const itemShopId = item && item.shop && item.shop._id
    ? item.shop._id
    : item && item.shop
  const productShopId = product.shop && product.shop._id
    ? product.shop._id
    : product.shop

  if (
    String(productShopId) !== String(shop._id) ||
    !item ||
    String(itemProductId) !== String(product._id) ||
    String(itemShopId) !== String(shop._id)
  ) {
    throw new AppError(404, 'Order item not found')
  }
  if (!canCancelOrderLine(item.status)) {
    throw new AppError(400, 'Order item is already cancelled')
  }

  const result = await orderRepository.cancelItem(
    order._id,
    item._id,
    product._id,
    shop._id
  )
  if (getMatchedCount(result) === 0) {
    throw new AppError(400, 'Order item is already cancelled')
  }

  try {
    const restoredProduct = await productRepository.increaseQuantity(
      product._id,
      item.quantity
    )
    if (!restoredProduct) throw new AppError(404, 'Product not found')
  } catch (error) {
    const restoredOrder = await orderRepository.restoreItemStatus(
      order._id,
      item._id,
      item.status
    )
    if (getMatchedCount(restoredOrder) === 0) {
      throw new AppError(500, 'Could not restore order status after cancellation failure')
    }
    throw error
  }
  return result
}

const findById = async (id) => {
  const order = await orderRepository.findById(id)
  if (!order) throw new AppError(400, 'Order not found')
  return order
}

const getStatusValues = () => orderRepository.getStatusValues()

const toPublicOrder = (order, { populateProduct = true } = {}) => {
  const result = order.toObject()
  result.products.forEach((item) => {
    if (item.shop) delete item.shop.owner
    const productId = item.product && item.product._id
      ? item.product._id
      : item.product
    if (populateProduct) {
      item.product = {
        _id: productId,
        name: item.productName || (item.product && item.product.name),
        price: item.unitPrice
      }
    }
    delete item.productName
    delete item.unitPrice
  })
  return result
}

export {
  create,
  createAuctionOrder,
  findByShop,
  findByUser,
  updateStatus,
  cancelItem,
  findById,
  getStatusValues,
  toPublicOrder
}
