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
const backupPath = getArgument('--backup')
const rollbackPath = getArgument('--rollback')
const applyChanges = process.argv.includes('--apply')

const numericValue = (value, { integer = false, min = 0 } = {}) => {
  if (value === undefined || value === null || value === '') return null
  const parsed = typeof value === 'number' ? value : Number(value)
  if (
    !Number.isFinite(parsed) ||
    parsed < min ||
    (integer && !Number.isInteger(parsed))
  ) return null
  return parsed
}

const restoreObjectId = (value) =>
  typeof value === 'string' && /^[a-f\d]{24}$/i.test(value)
    ? new mongoose.Types.ObjectId(value)
    : value

const run = async () => {
  if (applyChanges && (!backupPath || rollbackPath)) {
    throw new Error('--backup=<path> is required for --apply; do not combine with --rollback')
  }
  if (rollbackPath && applyChanges) {
    throw new Error('Use --rollback=<path> on its own')
  }
  await mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  })

  const database = mongoose.connection.db
  if (rollbackPath) {
    const backup = JSON.parse(fs.readFileSync(path.resolve(rollbackPath), 'utf8'))
    for (const document of backup.documents) {
      const set = {}
      const unset = {}
      Object.keys(document.fields).forEach((field) => {
        if (document.fields[field] === undefined) {
          unset[field] = ''
        } else {
          const value = document.fields[field]
          if (document.collection === 'orders' && field === 'products') {
            set[field] = value.map((line) => ({
              ...line,
              ...(line._id ? { _id: restoreObjectId(line._id) } : {}),
              ...(line.product
                ? { product: restoreObjectId(line.product) }
                : {}),
              ...(line.shop ? { shop: restoreObjectId(line.shop) } : {})
            }))
          } else if (document.collection === 'auctions' && field === 'bids') {
            set[field] = value.map((bid) => ({
              ...bid,
              ...(bid._id ? { _id: restoreObjectId(bid._id) } : {}),
              ...(bid.bidder
                ? { bidder: restoreObjectId(bid.bidder) }
                : {}),
              ...(bid.time ? { time: new Date(bid.time) } : {})
            }))
          } else {
            set[field] = value
          }
        }
      })
      const update = {}
      if (Object.keys(set).length) update.$set = set
      if (Object.keys(unset).length) update.$unset = unset
      await database.collection(document.collection).updateOne(
        { _id: new mongoose.Types.ObjectId(document.id) },
        update
      )
    }
    console.log(JSON.stringify({
      mode: 'rollback',
      documentsRestored: backup.documents.length
    }, null, 2))
    return
  }

  const collections = [
    { name: 'products', fields: ['quantity', 'price'] },
    { name: 'orders', fields: ['payment_id', 'products'] },
    { name: 'users', fields: ['stripe_customer'] },
    { name: 'auctions', fields: ['startingBid', 'bids'] }
  ]
  const updates = []
  const unresolved = []
  let scanned = 0

  for (const collectionInfo of collections) {
    const collection = database.collection(collectionInfo.name)
    const documents = await collection.find({}).toArray()
    scanned += documents.length
    for (const document of documents) {
      const set = {}
      const original = {}
      const markUpdate = (field, value) => {
        set[field] = value
        original[field.split('.')[0]] = document[field.split('.')[0]]
      }

      if (collectionInfo.name === 'products') {
        for (const field of ['quantity', 'price']) {
          const value = numericValue(document[field], {
            integer: field === 'quantity'
          })
          if (value === null) {
            unresolved.push({
              collection: collectionInfo.name,
              id: String(document._id),
              field,
              value: document[field]
            })
          } else if (typeof document[field] !== 'number') {
            markUpdate(field, value)
          }
        }
      } else if (
        collectionInfo.name === 'orders' ||
        collectionInfo.name === 'users'
      ) {
        const field = collectionInfo.name === 'orders'
          ? 'payment_id'
          : 'stripe_customer'
        const value = document[field]
        if (value !== undefined && value !== null && typeof value !== 'string') {
          const normalized = value && typeof value === 'object' && value.id
          if (typeof normalized === 'string') {
            markUpdate(field, normalized)
          } else {
            unresolved.push({
              collection: collectionInfo.name,
              id: String(document._id),
              field,
              value
            })
          }
        }
        if (collectionInfo.name === 'orders') {
          ;(document.products || []).forEach((line, index) => {
            const quantity = numericValue(line.quantity, { integer: true, min: 1 })
            const unitPrice = numericValue(line.unitPrice)
            if (quantity === null) {
              unresolved.push({
                collection: collectionInfo.name,
                id: String(document._id),
                field: `products.${index}.quantity`,
                value: line.quantity
              })
            } else if (typeof line.quantity !== 'number') {
              markUpdate(`products.${index}.quantity`, quantity)
            }
            if (unitPrice === null) {
              unresolved.push({
                collection: collectionInfo.name,
                id: String(document._id),
                field: `products.${index}.unitPrice`,
                value: line.unitPrice
              })
            } else if (typeof line.unitPrice !== 'number') {
              markUpdate(`products.${index}.unitPrice`, unitPrice)
            }
            if (typeof line.productName !== 'string' || !line.productName.trim()) {
              unresolved.push({
                collection: collectionInfo.name,
                id: String(document._id),
                field: `products.${index}.productName`,
                value: line.productName
              })
            }
          })
          }
      } else if (collectionInfo.name === 'auctions') {
        const startingBid = numericValue(document.startingBid)
        if (startingBid === null) {
          unresolved.push({
            collection: collectionInfo.name,
            id: String(document._id),
            field: 'startingBid',
            value: document.startingBid
          })
        } else if (typeof document.startingBid !== 'number') {
          markUpdate('startingBid', startingBid)
        }

        ;(document.bids || []).forEach((bid, index) => {
          const amount = numericValue(bid.bid)
          const time = new Date(bid.time)
          if (
            !bid.bidder ||
            amount === null ||
            !Number.isFinite(time.getTime())
          ) {
            unresolved.push({
              collection: collectionInfo.name,
              id: String(document._id),
              field: `bids.${index}`,
              value: bid
            })
            return
          }
          if (typeof bid.bid !== 'number') {
            markUpdate(`bids.${index}.bid`, amount)
          }
          if (!(bid.time instanceof Date)) {
            markUpdate(`bids.${index}.time`, time)
          }
        })
      }

      if (Object.keys(set).length) {
        updates.push({
          collection: collectionInfo.name,
          id: document._id,
          set,
          original
        })
      }
    }
  }

  if (applyChanges) {
    const backup = {
      createdAt: new Date().toISOString(),
      documents: updates.map(({ collection, id, original }) => ({
        collection,
        id,
        fields: original
      }))
    }
    fs.writeFileSync(
      path.resolve(backupPath),
      JSON.stringify(backup, null, 2),
      'utf8'
    )
    for (const update of updates) {
      await database.collection(update.collection).updateOne(
        { _id: update.id },
        { $set: update.set }
      )
    }
  }

  console.log(JSON.stringify({
    mode: applyChanges ? 'apply' : 'dry-run',
    documentsScanned: scanned,
    documentsUpdated: applyChanges ? updates.length : 0,
    unresolved
  }, null, 2))
  if (unresolved.length) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Model-field migration failed:', error)
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
