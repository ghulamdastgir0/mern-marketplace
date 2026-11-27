const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const mongoose = require('mongoose')

const getArgument = (name) => {
  const prefix = `${name}=`
  const argument = process.argv.find((value) => value.startsWith(prefix))
  return argument && argument.slice(prefix.length)
}

const mongoUri = process.env.MONGODB_URI ||
  process.env.MONGO_HOST ||
  `mongodb://${process.env.IP || 'localhost'}:${process.env.MONGO_PORT || '27017'}/mernproject`
const storageRoot = path.resolve(
  process.env.IMAGE_STORAGE_DIR || path.join(process.cwd(), 'storage', 'images')
)
const backupPath = getArgument('--backup')
const rollbackPath = getArgument('--rollback')
const applyChanges = process.argv.includes('--apply')
const finalize = process.argv.includes('--finalize')

const asBuffer = (data) => {
  if (Buffer.isBuffer(data)) return data
  if (data && typeof data.value === 'function') return data.value(true)
  return data ? Buffer.from(data) : null
}

const imagePath = (storageKey) => {
  if (
    typeof storageKey !== 'string' ||
    path.posix.isAbsolute(storageKey) ||
    storageKey.split(/[\\/]/).some((part) => part === '..' || part === '.')
  ) throw new Error('Invalid image storage key')
  const resolved = path.resolve(storageRoot, ...storageKey.split(/[\\/]/))
  if (!resolved.startsWith(storageRoot + path.sep)) {
    throw new Error('Invalid image storage key')
  }
  return resolved
}

const checksum = (data) =>
  crypto.createHash('sha256').update(data).digest('hex')

const run = async () => {
  if (applyChanges && finalize) {
    throw new Error('Use either --apply or --finalize, not both')
  }
  if (rollbackPath && (applyChanges || finalize)) {
    throw new Error('Use --rollback=<backup-directory> on its own')
  }
  if (finalize && !backupPath) {
    throw new Error('--backup=<directory> is required with --finalize')
  }
  await mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  })

  const database = mongoose.connection.db
  const collections = ['shops', 'products', 'auctions']
  const failures = []
  let scanned = 0
  let updated = 0

  for (const collectionName of collections) {
    const collection = database.collection(collectionName)
    const documents = await collection.find({
      $or: [
        { 'image.data': { $exists: true } },
        { 'image.storageKey': { $exists: true } }
      ]
    }).toArray()
    scanned += documents.length

    for (const document of documents) {
      const currentImage = document.image || {}
      const storageKey = currentImage.storageKey || `${collectionName}/${document._id}`
      const destination = imagePath(storageKey)

      if (rollbackPath) {
        if (currentImage.data || !currentImage.storageKey) continue
        const backupFile = path.resolve(rollbackPath, storageKey)
        const restoredData = await fs.promises.readFile(backupFile)
        await collection.updateOne(
          { _id: document._id },
          {
            $set: { 'image.data': restoredData },
            $unset: { 'image.storageKey': '' }
          }
        )
        updated += 1
        continue
      }

      const data = asBuffer(currentImage.data)
      if (finalize && !data) continue
      if (!data) {
        failures.push({
          collection: collectionName,
          id: String(document._id),
          reason: 'Image has a storage key but no embedded data'
        })
        continue
      }

      if (finalize) {
        const storedData = await fs.promises.readFile(destination)
        if (checksum(storedData) !== checksum(data)) {
          failures.push({
            collection: collectionName,
            id: String(document._id),
            reason: 'Stored image checksum does not match embedded image'
          })
          continue
        }
        const backupFile = path.resolve(backupPath, storageKey)
        await fs.promises.mkdir(path.dirname(backupFile), { recursive: true })
        await fs.promises.writeFile(backupFile, data)
        await collection.updateOne(
          { _id: document._id },
          { $unset: { 'image.data': '' } }
        )
        updated += 1
        continue
      }

      if (applyChanges) {
        await fs.promises.mkdir(path.dirname(destination), { recursive: true })
        await fs.promises.writeFile(destination, data)
        await collection.updateOne(
          { _id: document._id },
          { $set: { 'image.storageKey': storageKey } }
        )
        updated += 1
      }
    }
  }

  console.log(JSON.stringify({
    mode: rollbackPath ? 'rollback' : (finalize ? 'finalize' : (applyChanges ? 'apply' : 'dry-run')),
    storageRoot,
    documentsScanned: scanned,
    documentsUpdated: updated,
    failures
  }, null, 2))
  if (failures.length) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Image-storage migration failed:', error)
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
