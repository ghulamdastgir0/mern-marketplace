import formidable from 'formidable'
import fs from 'fs'
import path from 'path'
import AppError from '../errors/app-error'
import { storeImage } from './image-storage'

const parseMultipart = (req) => new Promise((resolve, reject) => {
  const form = new formidable.IncomingForm()
  form.keepExtensions = true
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
  const storageKey = `${entity.constructor.collection.collectionName}/${entity._id}`
  await storeImage(storageKey, data)
  entity.image.storageKey = storageKey
  entity.image.contentType = files[imageField].type
  entity.image.data = undefined
  return entity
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
  sendDefaultImage
}
