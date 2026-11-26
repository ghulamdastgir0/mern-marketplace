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
    const ownerId = owner && owner._id ? owner._id : owner

    if (!req.auth || !strictIdEquals(ownerId, req.auth._id)) {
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

export { strictIdEquals, hasAuthorization, hasOwner, isSeller }
