import { readImage } from './image-storage'

const withImageData = async (value) => {
  if (Array.isArray(value)) {
    return Promise.all(value.map(withImageData))
  }
  if (!value) return value

  const result = typeof value.toObject === 'function'
    ? value.toObject()
    : { ...value }
  if (result.image && result.image.storageKey) {
    result.image = await readImage(result.image)
  }
  return result
}

export { withImageData }
