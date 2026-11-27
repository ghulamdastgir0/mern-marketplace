import extend from 'lodash/extend'
import pick from 'lodash/pick'
import * as productRepository from '../repositories/product.repository'
import AppError from '../errors/app-error'
import { attachImage } from '../utils/image.service'
import { ownsProduct } from '../domain/ownership'

const PRODUCT_FIELDS = ['name', 'description', 'category', 'quantity', 'price']

const create = async (fields, shop, files) => {
  const product = productRepository.create(pick(fields, PRODUCT_FIELDS))
  product.shop = shop
  await attachImage(product, files)
  return productRepository.save(product)
}

const findById = async (id) => {
  const product = await productRepository.findById(id)
  if (!product) throw new AppError(400, 'Product not found')
  return product
}

const update = async (product, fields, files, shop, userId) => {
  if (!ownsProduct(userId, product, shop)) {
    throw new AppError(403, 'User is not authorized')
  }
  extend(product, pick(fields, PRODUCT_FIELDS))
  product.updated = Date.now()
  await attachImage(product, files)
  return productRepository.save(product)
}

const remove = async (product, shop, userId) => {
  if (!ownsProduct(userId, product, shop)) {
    throw new AppError(403, 'User is not authorized')
  }
  if (await productRepository.hasOrderLines(product._id)) {
    throw new AppError(409, 'Cannot delete a product referenced by orders')
  }
  return productRepository.remove(product)
}
const findByShop = (shopId) => productRepository.findByShop(shopId)
const findLatest = () => productRepository.findLatest()
const findRelated = (product) =>
  productRepository.findRelated(product._id, product.category)
const findCategories = () => productRepository.findCategories()

const search = (params) => {
  const query = {}
  if (params.search) {
    const searchTerm = String(params.search).slice(0, 100)
    const escapedSearchTerm = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    query.name = { $regex: escapedSearchTerm, $options: 'i' }
  }
  if (params.category && params.category !== 'All') {
    query.category = params.category
  }
  return productRepository.search(query)
}

export {
  create,
  findById,
  update,
  remove,
  findByShop,
  findLatest,
  findRelated,
  findCategories,
  search
}
