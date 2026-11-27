import Auction from '../models/auction.model'
import extend from 'lodash/extend'
import pick from 'lodash/pick'
import {
  parseMultipartWithMessage,
  attachImage,
  sendDefaultImage
} from '../utils/image.service'
import defaultImage from './../../client/assets/images/default.png'
import { hasOwner } from '../middleware/authorization.middleware'
import asyncHandler from '../middleware/async-handler'
import AppError from '../errors/app-error'
import { readImage } from '../utils/image-storage'
import auctionService from '../services/auction.service'

const create = async (req, res) => {
  const { fields, files } = await parseMultipartWithMessage(
    req,
    'Image could not be uploaded'
  )
  const auction = new Auction(pick(fields, [
    'itemName',
    'description',
    'startingBid',
    'bidStart',
    'bidEnd'
  ]))
  auction.seller = req.profile
  await attachImage(auction, files)
  const result = await auction.save()
  return res.status(200).json(result)
}

const auctionByID = async (req, res, next, id) => {
  const auction = await auctionService.findById(id)
  if (!auction) throw new AppError(400, 'Auction not found')
  req.auction = auction
  return next()
}

const photo = async (req, res, next) => {
  const image = await readImage(req.auction.image)
  if (!image) return next()
  res.set('Content-Type', image.contentType)
  return res.send(image.data)
}
const defaultPhoto = (req, res) => {
  return sendDefaultImage(res, defaultImage)
}

const read = (req, res) => {
  req.auction.image = undefined
  return res.json(req.auction)
}

const update = async (req, res) => {
  const { fields, files } = await parseMultipartWithMessage(
    req,
    'Photo could not be uploaded'
  )
  let auction = req.auction
  auction = extend(auction, pick(fields, [
    'itemName',
    'description',
    'startingBid',
    'bidStart',
    'bidEnd'
  ]))
  auction.updated = Date.now()
  await attachImage(auction, files)
  const result = await auction.save()
  return res.json(result)
}

const remove = async (req, res) => {
  const deletedAuction = await auctionService.remove(req.auction)
  return res.json(deletedAuction)
}

const listOpen = async (req, res) => {
  return res.json(await auctionService.listOpen())
}


const listBySeller = async (req, res) => {
  return res.json(await auctionService.listBySeller(req.profile._id))
}
const listByBidder = async (req, res) => {
  return res.json(await auctionService.listByBidder(req.profile._id))
}

const isSeller = hasOwner('auction', 'seller')

export default {
  create: asyncHandler(create),
  auctionByID: asyncHandler(auctionByID),
  photo: asyncHandler(photo),
  defaultPhoto,
  listOpen: asyncHandler(listOpen),
  listBySeller: asyncHandler(listBySeller),
  listByBidder: asyncHandler(listByBidder),
  read,
  update: asyncHandler(update),
  isSeller,
  remove: asyncHandler(remove)
}
