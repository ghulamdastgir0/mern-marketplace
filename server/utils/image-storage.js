import fs from 'fs'
import path from 'path'
import AppError from '../errors/app-error'

const storageRoot = () => path.resolve(
  process.env.IMAGE_STORAGE_DIR || path.join(process.cwd(), 'storage', 'images')
)

const resolveImagePath = (storageKey) => {
  if (typeof storageKey !== 'string' || !storageKey.trim()) {
    throw new AppError(500, 'Invalid image storage key')
  }
  const normalizedKey = storageKey.replace(/\\/g, '/')
  if (
    path.posix.isAbsolute(normalizedKey) ||
    normalizedKey.split('/').some((part) => part === '..' || part === '.')
  ) {
    throw new AppError(500, 'Invalid image storage key')
  }
  const root = storageRoot()
  const imagePath = path.resolve(root, ...normalizedKey.split('/'))
  if (!imagePath.startsWith(root + path.sep)) {
    throw new AppError(500, 'Invalid image storage key')
  }
  return imagePath
}

const storeImage = async (storageKey, data) => {
  if (!Buffer.isBuffer(data)) {
    throw new AppError(400, 'Image data must be a buffer')
  }
  const imagePath = resolveImagePath(storageKey)
  await fs.promises.mkdir(path.dirname(imagePath), { recursive: true })
  await fs.promises.writeFile(imagePath, data)
  return storageKey
}

const deleteImage = async (storageKey) => {
  if (!storageKey) return
  await fs.promises.rm(resolveImagePath(storageKey), { force: true })
}

const readImage = async (image) => {
  if (!image) return null
  if (image.storageKey) {
    return {
      data: await fs.promises.readFile(resolveImagePath(image.storageKey)),
      contentType: image.contentType
    }
  }
  if (image.data && image.data.length) {
    return { data: image.data, contentType: image.contentType }
  }
  return null
}

export { storeImage, deleteImage, readImage }
