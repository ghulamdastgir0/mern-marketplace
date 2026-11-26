import User from '../models/user.model'
import extend from 'lodash/extend'
import errorHandler from './../helpers/dbErrorHandler'
import createPaymentGateway from './../integrations/payment.service'
import { isSeller as sellerGuard } from './../middleware/authorization.middleware'

const paymentGateway = createPaymentGateway()

const create = async (req, res) => {
  const user = new User(req.body)
  try {
    await user.save()
    return res.status(200).json({
      message: "Successfully signed up!"
    })
  } catch (err) {
    return res.status(400).json({
      error: errorHandler.getErrorMessage(err)
    })
  }
}

/**
 * Load user and append to req.
 */
const userByID = async (req, res, next, id) => {
  try {
    let user = await User.findById(id)
    if (!user)
      return res.status('400').json({
        error: "User not found"
      })
    req.profile = user
    next()
  } catch (err) {
    return res.status('400').json({
      error: "Could not retrieve user"
    })
  }
}

const read = (req, res) => {
  req.profile.hashed_password = undefined
  req.profile.salt = undefined
  return res.json(req.profile)
}

const list = async (req, res) => {
  try {
    let users = await User.find().select('name email updated created')
    res.json(users)
  } catch (err) {
    return res.status(400).json({
      error: errorHandler.getErrorMessage(err)
    })
  }
}

const update = async (req, res) => {
  try {
    let user = req.profile
    user = extend(user, req.body)
    user.updated = Date.now()
    await user.save()
    user.hashed_password = undefined
    user.salt = undefined
    res.json(user)
  } catch (err) {
    return res.status(400).json({
      error: errorHandler.getErrorMessage(err)
    })
  }
}

const remove = async (req, res) => {
  try {
    let user = req.profile
    let deletedUser = await user.remove()
    deletedUser.hashed_password = undefined
    deletedUser.salt = undefined
    res.json(deletedUser)
  } catch (err) {
    return res.status(400).json({
      error: errorHandler.getErrorMessage(err)
    })
  }
}

const isSeller = sellerGuard

const stripe_auth = (req, res, next) => {
  paymentGateway.exchangeOAuthCode(req.body.stripe)
    .then((body) => {
      req.body.stripe_seller = body
      return next()
    })
    .catch((error) => res.status(error.status || 400).json({
      error: error.message
    }))
}

const stripeCustomer = (req, res, next) => {
  paymentGateway.createOrUpdateCustomer({
    customerId: req.profile.stripe_customer,
    email: req.profile.email,
    token: req.body.token
  }).then(async (customer) => {
    if (!req.profile.stripe_customer) {
      await User.updateOne(
        { _id: req.profile._id },
        { $set: { stripe_customer: customer.id } }
      )
    }
    req.body.order.payment_id = customer.id
    return next()
  }).catch((error) => res.status(400).send({
    error: errorHandler.getErrorMessage(error)
  }))
}

const createCharge = (req, res, next) => {
  if(!req.profile.stripe_seller){
    return res.status('400').json({
      error: "Please connect your Stripe account"
    })
  }
  paymentGateway.createCharge({
    amount: req.body.amount,
    customerId: req.order.payment_id,
    stripeAccountId: req.profile.stripe_seller.stripe_user_id
  }).then(() => next()).catch((error) => res.status(400).send({
    error: errorHandler.getErrorMessage(error)
  }))
}

export default {
  create,
  userByID,
  read,
  list,
  remove,
  update,
  isSeller,
  stripe_auth,
  stripeCustomer,
  createCharge
}
