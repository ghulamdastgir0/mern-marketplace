import {
  parseMultipartWithMessage,
  sendDefaultImage
} from '../utils/image.service'
import { hasOwner } from '../middleware/authorization.middleware'
import asyncHandler from '../middleware/async-handler'
import defaultImage from './../../client/assets/images/default.png'
import * as shopService from '../services/shop.service'
import { readImage } from '../utils/image-storage'
import { withImageData } from '../utils/image-response'

const create = async (req, res) => {
  const { fields, files } = await parseMultipartWithMessage(
    req,
    'Image could not be uploaded'
  )
  const result = await shopService.create(fields, req.profile, files)
  return res.status(200).json(await withImageData(result))
}

const shopByID = async (req, res, next, id) => {
  req.shop = await shopService.findById(id)
  return next()
}

const photo = async (req, res, next) => {
  const image = await readImage(req.shop.image)
  if (!image) return next()
  res.set('Content-Type', image.contentType)
  return res.send(image.data)
}
const defaultPhoto = (req, res) => {
  return sendDefaultImage(res, defaultImage)
}

const read = (req, res) => {
  req.shop.image = undefined
  return res.json(req.shop)
}

const update = async (req, res) => {
  const { fields, files } = await parseMultipartWithMessage(
    req,
    'Photo could not be uploaded'
  )
  const result = await shopService.update(
    req.shop,
    fields,
    files,
    req.auth._id
  )
  return res.json(await withImageData(result))
}

const remove = async (req, res) => {
  const deletedShop = await shopService.remove(req.shop, req.auth._id)
  return res.json(await withImageData(deletedShop))
}

const list = async (req, res) => {
  return res.json(await withImageData(await shopService.list()))
}

const listByOwner = async (req, res) => {
  return res.json(await withImageData(await shopService.listByOwner(req.profile._id)))
}

const isOwner = hasOwner('shop', 'owner')

export default {
  create: asyncHandler(create),
  shopByID: asyncHandler(shopByID),
  photo: asyncHandler(photo),
  defaultPhoto,
  list: asyncHandler(list),
  listByOwner: asyncHandler(listByOwner),
  read,
  update: asyncHandler(update),
  isOwner,
  remove: asyncHandler(remove)
}
