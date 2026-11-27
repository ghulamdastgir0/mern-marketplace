import { isSeller as sellerGuard } from './../middleware/authorization.middleware'
import asyncHandler from '../middleware/async-handler'
import * as userService from '../services/user.service'

const create = async (req, res) => {
  await userService.create(req.body)
  return res.status(200).json({
    message: "Successfully signed up!"
  })
}

/**
 * Load user and append to req.
 */
const userByID = async (req, res, next, id) => {
  req.profile = await userService.findById(id)
  return next()
}

const read = (req, res) => {
  const user = req.profile
  return res.json({
    _id: user._id,
    name: user.name,
    email: user.email,
    seller: user.seller,
    created: user.created,
    updated: user.updated,
    stripe_connected: !!user.stripe_seller
  })
}

const list = async (req, res) => {
  return res.json(await userService.list())
}

const update = async (req, res) => {
  const user = await userService.update(
    req.profile,
    req.body,
    req.stripeSeller
  )
  user.hashed_password = undefined
  user.salt = undefined
  return res.json(user)
}

const remove = async (req, res) => {
  const deletedUser = await userService.remove(req.profile)
  deletedUser.hashed_password = undefined
  deletedUser.salt = undefined
  return res.json(deletedUser)
}

const isSeller = sellerGuard

const stripe_auth = async (req, res, next) => {
  const paymentGateway = req.app.locals.paymentGateway
  req.stripeSeller = await userService.exchangeOAuthCode(
    req.body.stripe,
    paymentGateway
  )
  return next()
}

const stripeCustomer = async (req, res, next) => {
  const paymentGateway = req.app.locals.paymentGateway
  const customer = await userService.createOrUpdateCustomer(
    req.profile,
    req.body.token,
    paymentGateway
  )
  req.body.order.payment_id = customer.id
  return next()
}

const createCharge = async (req, res, next) => {
  const paymentGateway = req.app.locals.paymentGateway
  await userService.createCharge({
    profile: req.profile,
    order: req.order,
    shop: req.shop,
    cartItemId: req.body.cartItemId,
    paymentGateway
  })
  return next()
}

export default {
  create: asyncHandler(create),
  userByID: asyncHandler(userByID),
  read,
  list: asyncHandler(list),
  remove: asyncHandler(remove),
  update: asyncHandler(update),
  isSeller,
  stripe_auth: asyncHandler(stripe_auth),
  stripeCustomer: asyncHandler(stripeCustomer),
  createCharge: asyncHandler(createCharge)
}
