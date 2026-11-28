import {
  parseMultipartWithMessage,
  sendDefaultImage
} from '../utils/image.service'
import defaultImage from './../../client/assets/images/default.png'
import asyncHandler from '../middleware/async-handler'
import * as productService from '../services/product.service'
import { readImage } from '../utils/image-storage'
import { withImageData } from '../utils/image-response'

const create = async (req, res) => {
  const { fields, files } = await parseMultipartWithMessage(
    req,
    'Image could not be uploaded'
  )
  const result = await productService.create(fields, req.shop, files)
  return res.json(await withImageData(result))
}

const productByID = async (req, res, next, id) => {
  req.product = await productService.findById(id)
  return next()
}

const photo = async (req, res, next) => {
  const image = await readImage(req.product.image)
  if (!image) return next()
  res.set('Content-Type', image.contentType)
  return res.send(image.data)
}
const defaultPhoto = (req, res) => {
  return sendDefaultImage(res, defaultImage)
}

const read = (req, res) => {
  req.product.image = undefined
  return res.json(req.product)
}

const update = async (req, res) => {
  const { fields, files } = await parseMultipartWithMessage(
    req,
    'Photo could not be uploaded'
  )
  const result = await productService.update(
    req.product,
    fields,
    files,
    req.shop,
    req.auth._id
  )
  return res.json(await withImageData(result))
}

const remove = async (req, res) => {
  const deletedProduct = await productService.remove(
    req.product,
    req.shop,
    req.auth._id
  )
  return res.json(await withImageData(deletedProduct))
}

const listByShop = async (req, res) => {
  return res.json(await productService.findByShop(req.shop._id))
}

const listLatest = async (req, res) => {
  return res.json(await withImageData(await productService.findLatest()))
}

const listRelated = async (req, res) => {
  return res.json(await withImageData(await productService.findRelated(req.product)))
}

const listCategories = async (req, res) => {
  return res.json(await productService.findCategories())
}

const list = async (req, res) => {
  return res.json(await productService.search(req.query))
}

export default {
  create: asyncHandler(create),
  productByID: asyncHandler(productByID),
  photo: asyncHandler(photo),
  defaultPhoto,
  read,
  update: asyncHandler(update),
  remove: asyncHandler(remove),
  listByShop: asyncHandler(listByShop),
  listLatest: asyncHandler(listLatest),
  listRelated: asyncHandler(listRelated),
  listCategories: asyncHandler(listCategories),
  list: asyncHandler(list)
}
