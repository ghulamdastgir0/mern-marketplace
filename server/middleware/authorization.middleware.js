import { ownsResource } from '../domain/ownership'

const strictIdEquals = (left, right) => {
  if (left == null || right == null) return false
  return String(left) === String(right)
}

const hasAuthorization = (profileProperty = 'profile') => (req, res, next) => {
  const profile = req[profileProperty]
  const authorized = profile && req.auth &&
    strictIdEquals(profile._id, req.auth._id)

  if (!authorized) {
    return res.status(403).json({ error: 'User is not authorized' })
  }
  return next()
}

const hasOwner = (resourceProperty, ownerProperty = 'owner') =>
  (req, res, next) => {
    const resource = req[resourceProperty]
    const owner = resource && resource[ownerProperty]

    if (!req.auth || !ownsResource(req.auth._id, owner)) {
      return res.status(403).json({ error: 'User is not authorized' })
    }
    return next()
  }

const isSeller = (req, res, next) => {
  if (!req.profile || !req.profile.seller) {
    return res.status(403).json({ error: 'User is not a seller' })
  }
  return next()
}

const hasOrderAccess = (req, res, next) => {
  const order = req.order
  const userId = req.auth && req.auth._id
  const isBuyer = order && strictIdEquals(order.user, userId)
  const isShopOwner = order && order.products.some((item) => {
    const owner = item.shop && item.shop.owner
    const ownerId = owner && owner._id ? owner._id : owner
    return strictIdEquals(ownerId, userId)
  })

  if (!isBuyer && !isShopOwner) {
    return res.status(403).json({ error: 'User is not authorized' })
  }
  return next()
}

export { strictIdEquals, hasAuthorization, hasOwner, hasOrderAccess, isSeller }
