import Shop from '../models/shop.model'
import extend from 'lodash/extend'
import errorHandler from './../helpers/dbErrorHandler'
import { parseMultipart, attachImage } from '../utils/image.service'
import { hasOwner } from '../middleware/authorization.middleware'
import defaultImage from './../../client/assets/images/default.png'

const create = async (req, res) => {
  try {
    const { fields, files } = await parseMultipart(req)
    let shop = new Shop(fields)
    shop.owner = req.profile
    attachImage(shop, files)
    const result = await shop.save()
    return res.status(200).json(result)
  } catch (err) {
    return res.status(400).json({
      error: err.message === 'Image could not be uploaded'
        ? err.message
        : errorHandler.getErrorMessage(err)
    })
  }
}

const shopByID = async (req, res, next, id) => {
  try {
    let shop = await Shop.findById(id).populate('owner', '_id name').exec()
    if (!shop)
      return res.status('400').json({
        error: "Shop not found"
      })
    req.shop = shop
    next()
  } catch (err) {
    return res.status('400').json({
      error: "Could not retrieve shop"
    })
  }
}

const photo = (req, res, next) => {
  if(req.shop.image.data){
    res.set("Content-Type", req.shop.image.contentType)
    return res.send(req.shop.image.data)
  }
  next()
}
const defaultPhoto = (req, res) => {
  return res.sendFile(process.cwd()+defaultImage)
}

const read = (req, res) => {
  req.shop.image = undefined
  return res.json(req.shop)
}

const update = async (req, res) => {
  try {
    const { fields, files } = await parseMultipart(req)
    let shop = req.shop
    shop = extend(shop, fields)
    shop.updated = Date.now()
    attachImage(shop, files)
    const result = await shop.save()
    return res.json(result)
  } catch (err) {
    return res.status(400).json({
      error: errorHandler.getErrorMessage(err)
    })
  }
}

const remove = async (req, res) => {
  try {
    let shop = req.shop
    let deletedShop = await shop.remove()
    return res.json(deletedShop)
  } catch (err) {
    return res.status(400).json({
      error: errorHandler.getErrorMessage(err)
    })
  }  
}

const list = async (req, res) => {
  try {
    let shops = await Shop.find()
    res.json(shops)
  } catch (err){
    return res.status(400).json({
      error: errorHandler.getErrorMessage(err)
    })
  }
}

const listByOwner = async (req, res) => {
  try {
    let shops = await Shop.find({owner: req.profile._id}).populate('owner', '_id name')
    res.json(shops)
  } catch (err){
    return res.status(400).json({
      error: errorHandler.getErrorMessage(err)
    })
  }
}

const isOwner = hasOwner('shop', 'owner')

export default {
  create,
  shopByID,
  photo,
  defaultPhoto,
  list,
  listByOwner,
  read,
  update,
  isOwner,
  remove
}
