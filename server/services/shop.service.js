import extend from 'lodash/extend'
import pick from 'lodash/pick'
import * as shopRepository from '../repositories/shop.repository'
import AppError from '../errors/app-error'
import { attachImage } from '../utils/image.service'
import { ownsShop } from '../domain/ownership'

const create = async (fields, owner, files) => {
  const shop = shopRepository.create(pick(fields, ['name', 'description']))
  shop.owner = owner
  await attachImage(shop, files)
  return shopRepository.save(shop)
}

const findById = async (id) => {
  const shop = await shopRepository.findById(id)
  if (!shop) throw new AppError(400, 'Shop not found')
  return shop
}

const update = async (shop, fields, files, userId) => {
  if (!ownsShop(userId, shop)) {
    throw new AppError(403, 'User is not authorized')
  }
  extend(shop, pick(fields, ['name', 'description']))
  shop.updated = Date.now()
  await attachImage(shop, files)
  return shopRepository.save(shop)
}

const remove = async (shop, userId) => {
  if (!ownsShop(userId, shop)) {
    throw new AppError(403, 'User is not authorized')
  }
  if (await shopRepository.hasDependents(shop._id)) {
    throw new AppError(409, 'Cannot delete a shop with dependent records')
  }
  return shopRepository.remove(shop)
}
const list = () => shopRepository.findAll()
const listByOwner = (ownerId) => shopRepository.findByOwner(ownerId)

export { create, findById, update, remove, list, listByOwner }
