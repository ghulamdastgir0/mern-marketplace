const idOf = (value) => value && value._id ? value._id : value

const ownsResource = (userId, owner) => {
  const ownerId = idOf(owner)
  return userId != null && ownerId != null &&
    String(userId) === String(ownerId)
}

const ownsShop = (userId, shop) =>
  Boolean(shop && ownsResource(userId, shop.owner))

const ownsProduct = (userId, product, shop) => {
  if (!product || !shop) return false
  return ownsResource(idOf(product.shop), shop._id) && ownsShop(userId, shop)
}

export { ownsResource, ownsShop, ownsProduct }
