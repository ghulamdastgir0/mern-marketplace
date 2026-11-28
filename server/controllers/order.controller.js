import asyncHandler from '../middleware/async-handler'
import * as orderService from '../services/order.service'

const create = async (req, res) => {
  const result = await orderService.create(req.body.order, req.profile)
  return res.status(200).json(
    orderService.toPublicOrder(result, { populateProduct: false })
  )
}

const listByShop = async (req, res) => {
  return res.json(await orderService.findByShop(req.shop._id))
}

const update = async (req, res) => {
  const result = await orderService.updateStatus(
    req.shop._id,
    req.body.cartItemId,
    req.body.status
  )
  return res.json(result)
}

const cancelItem = async (req, res) => {
  const result = await orderService.cancelItem(
    req.body.cartItemId,
    req.shop,
    req.product,
  )
  return res.json(result)
}

const getStatusValues = (req, res) => {
  return res.json(orderService.getStatusValues())
}

const orderByID = async (req, res, next, id) => {
  req.order = await orderService.findById(id)
  return next()
}

const listByUser = async (req, res) => {
  return res.json(await orderService.findByUser(req.profile._id))
}

const read = (req, res) => {
  return res.json(orderService.toPublicOrder(req.order))
}

export default {
  create: asyncHandler(create),
  listByShop: asyncHandler(listByShop),
  update: asyncHandler(update),
  cancelItem: asyncHandler(cancelItem),
  getStatusValues,
  orderByID: asyncHandler(orderByID),
  listByUser: asyncHandler(listByUser),
  read
}
