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
const mappingPath = getArgument('--mapping')
const backupPath = getArgument('--backup')
const rollbackPath = getArgument('--rollback')
const applyChanges = process.argv.includes('--apply')

const run = async () => {
  if (applyChanges && (!backupPath || rollbackPath)) {
    throw new Error('--backup=<path> is required for --apply; do not combine with --rollback')
  }
  if (rollbackPath && applyChanges) {
    throw new Error('Use --rollback=<path> on its own')
  }
  const mapping = mappingPath
    ? JSON.parse(fs.readFileSync(path.resolve(mappingPath), 'utf8'))
    : {}
  await mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  })

  if (rollbackPath) {
    const backup = JSON.parse(fs.readFileSync(path.resolve(rollbackPath), 'utf8'))
    for (const order of backup) {
      const products = order.products.map((line) => ({
        ...line,
        ...(line._id ? { _id: new mongoose.Types.ObjectId(line._id) } : {}),
        ...(line.product
          ? { product: new mongoose.Types.ObjectId(line.product) }
          : {}),
        ...(line.shop ? { shop: new mongoose.Types.ObjectId(line.shop) } : {})
      }))
      await mongoose.connection.db.collection('orders').updateOne(
        { _id: new mongoose.Types.ObjectId(order._id) },
        { $set: { products } }
      )
    }
    console.log(JSON.stringify({
      mode: 'rollback',
      ordersRestored: backup.length
    }, null, 2))
    return
  }

  const orders = await mongoose.connection.db.collection('orders')
    .find({}, { projection: { products: 1 } })
    .toArray()
  const pendingUpdates = []
  const unresolved = []
  const backups = []

  orders.forEach((order) => {
    const updates = {}
    let hasChanges = false
    ;(order.products || []).forEach((line, index) => {
      if (line.productName && Number.isFinite(line.unitPrice)) return
      const key = `${order._id}:${line._id}`
      const snapshot = mapping[key]
      if (
        snapshot &&
        typeof snapshot.productName === 'string' &&
        snapshot.productName.trim() &&
        Number.isFinite(snapshot.unitPrice) &&
        snapshot.unitPrice >= 0
      ) {
        updates[`products.${index}.productName`] = snapshot.productName.trim()
        updates[`products.${index}.unitPrice`] = snapshot.unitPrice
        hasChanges = true
      } else {
        unresolved.push({ orderId: String(order._id), lineId: String(line._id) })
      }
    })
    if (hasChanges) {
      pendingUpdates.push({ _id: order._id, updates })
      backups.push({ _id: String(order._id), products: order.products })
    }
  })

  if (applyChanges) {
    if (backupPath) {
      fs.writeFileSync(
        path.resolve(backupPath),
        JSON.stringify(backups, null, 2),
        'utf8'
      )
    }
    for (const update of pendingUpdates) {
      await mongoose.connection.db.collection('orders').updateOne(
        { _id: update._id },
        { $set: update.updates }
      )
    }
  }

  console.log(JSON.stringify({
    mode: applyChanges ? 'apply' : 'dry-run',
    ordersScanned: orders.length,
    ordersUpdated: applyChanges ? pendingUpdates.length : 0,
    unresolvedLines: unresolved
  }, null, 2))
  if (unresolved.length) process.exitCode = 1
}

run()
  .catch((error) => {
    console.error('Order-line snapshot migration failed:', error)
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
