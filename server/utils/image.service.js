import formidable from 'formidable'
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import AppError from '../errors/app-error'
import { storeImage, deleteImage } from './image-storage'

const MAX_IMAGE_FILE_SIZE = 16 * 1024 * 1024 - 1024

const parseMultipart = (req) => new Promise((resolve, reject) => {
  const form = new formidable.IncomingForm()
  form.keepExtensions = true
  form.maxFileSize = MAX_IMAGE_FILE_SIZE
  form.parse(req, (err, fields, files) => {
    if (err) {
      const uploadError = new Error(err.message)
      uploadError.code = 'UPLOAD_FAILED'
      return reject(uploadError)
    }
    return resolve({ fields, files })
  })
})

const attachImage = async (entity, files, imageField = 'image') => {
  if (!files || !files[imageField]) return entity
  const data = await fs.promises.readFile(files[imageField].path)
  const collectionName = entity.constructor.collection.collectionName
  const storageKey = `${collectionName}/${entity._id}/${crypto.randomBytes(16).toString('hex')}`
  entity.image.storageKey = storageKey
  entity.image.contentType = files[imageField].type
  entity.image.data = undefined
  await storeImage(storageKey, data)
  return entity
}

const saveWithImage = async (entity, files, save, imageField = 'image') => {
  const previousStorageKey = entity.image && entity.image.storageKey
  try {
    await attachImage(entity, files, imageField)
    const savedEntity = await save(entity)
    const newStorageKey = entity.image && entity.image.storageKey
    if (previousStorageKey && previousStorageKey !== newStorageKey) {
      try {
        await deleteImage(previousStorageKey)
      } catch (error) {
        console.error('Could not remove replaced image:', error)
      }
    }
    return savedEntity
  } catch (error) {
    const newStorageKey = entity.image && entity.image.storageKey
    if (newStorageKey && newStorageKey !== previousStorageKey) {
      try {
        await deleteImage(newStorageKey)
      } catch (cleanupError) {
        console.error('Could not remove image after save failure:', cleanupError)
      }
    }
    throw error
  }
}

const parseMultipartWithMessage = async (req, message) => {
  try {
    return await parseMultipart(req)
  } catch (error) {
    if (error.code === 'UPLOAD_FAILED') {
      throw new AppError(400, message, { message })
    }
    throw error
  }
}

const sendDefaultImage = (res, image) => {
  const builtImage = path.join(process.cwd(), 'dist', path.basename(image))
  const imagePath = fs.existsSync(builtImage) ? builtImage : image
  return res.sendFile(imagePath)
}

export {
  parseMultipart,
  parseMultipartWithMessage,
  attachImage,
  saveWithImage,
  sendDefaultImage
}
