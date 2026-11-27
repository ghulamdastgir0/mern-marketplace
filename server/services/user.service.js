import extend from 'lodash/extend'
import pick from 'lodash/pick'
import * as userRepository from '../repositories/user.repository'
import * as credentialService from './credential.service'
import AppError from '../errors/app-error'
import { strictIdEquals } from '../middleware/authorization.middleware'
import { calculateChargeAmount } from '../domain/charge'

const USER_FIELDS = ['name', 'email', 'password', 'seller']

const create = async (values) => {
  const user = userRepository.create(pick(values, USER_FIELDS))
  if (Object.prototype.hasOwnProperty.call(values, 'password')) {
    if (values.password) {
      await credentialService.setPassword(user, values.password)
    } else {
      user.password = values.password
    }
  }
  return userRepository.save(user)
}

const findById = async (id) => {
  const user = await userRepository.findById(id)
  if (!user) throw new AppError(400, 'User not found')
  return user
}

const findByEmail = (email) => userRepository.findByEmail(email)
const authenticate = (user, password) =>
  credentialService.authenticate(user, password)
const list = () => userRepository.findPublicProfiles()
const save = (user) => userRepository.save(user)
const remove = async (user) => {
  if (await userRepository.hasDependents(user._id)) {
    throw new AppError(409, 'Cannot delete a user with dependent records')
  }
  return userRepository.remove(user)
}

const update = async (user, values, stripeSeller) => {
  const fields = pick(values, USER_FIELDS.filter((field) => field !== 'password'))
  extend(user, fields)
  if (values.password) {
    await credentialService.setPassword(user, values.password)
  }
  if (stripeSeller) user.stripe_seller = stripeSeller
  user.updated = Date.now()
  return userRepository.save(user)
}

const createOrUpdateCustomer = async (profile, token, paymentGateway) => {
  try {
    const customer = await paymentGateway.createOrUpdateCustomer({
      customerId: profile.stripe_customer,
      email: profile.email,
      token
    })
    if (!profile.stripe_customer) {
      await userRepository.updateStripeCustomer(profile._id, customer.id)
    }
    return customer
  } catch (error) {
    console.error('Payment provider customer operation failed:', error)
    throw new AppError(
      400,
      profile.stripe_customer
        ? 'Could not update charge details'
        : 'Could not create charge details'
    )
  }
}

const exchangeOAuthCode = async (code, paymentGateway) => {
  try {
    return await paymentGateway.exchangeOAuthCode(code)
  } catch (error) {
    throw new AppError(error.status || 400, error.message)
  }
}

const createCharge = async ({
  profile,
  order,
  shop,
  cartItemId,
  paymentGateway
}) => {
  const shopOwnerId = shop.owner && shop.owner._id
    ? shop.owner._id
    : shop.owner
  if (!strictIdEquals(profile._id, shopOwnerId)) {
    throw new AppError(403, 'User is not authorized')
  }
  if (!profile.stripe_seller) {
    throw new AppError(400, 'Please connect your Stripe account')
  }
  const cartItem = order.products.find((item) =>
    strictIdEquals(item._id, cartItemId)
  )
  const shopId = cartItem && cartItem.shop && cartItem.shop._id
    ? cartItem.shop._id
    : cartItem && cartItem.shop

  if (!cartItem || !strictIdEquals(shopId, shop._id) || !cartItem.product) {
    throw new AppError(400, 'Order item does not belong to this shop')
  }
  if (cartItem.status === 'Cancelled') {
    throw new AppError(400, 'Cannot charge a cancelled order item')
  }
  const amount = calculateChargeAmount(
    cartItem.unitPrice,
    cartItem.quantity
  )
  try {
    return await paymentGateway.createCharge({
      amount,
      customerId: order.payment_id,
      stripeAccountId: profile.stripe_seller.stripe_user_id
    })
  } catch (error) {
    console.error('Payment provider charge failed:', error)
    throw new AppError(400, 'Could not create charge')
  }
}

export {
  create,
  findById,
  findByEmail,
  authenticate,
  list,
  save,
  remove,
  update,
  createOrUpdateCustomer,
  exchangeOAuthCode,
  createCharge
}
