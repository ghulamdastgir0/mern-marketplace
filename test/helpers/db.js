import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'

let mongoServer

const startDb = async () => {
  mongoServer = await MongoMemoryServer.create({
    binary: { version: '4.2.17' }
  })
  await mongoose.connect(await mongoServer.getUri(), {
    useNewUrlParser: true,
    useUnifiedTopology: true
  })
}

const clearDb = async () => {
  const collections = Object.values(mongoose.connection.collections)
  await Promise.all(collections.map((collection) => collection.deleteMany({})))
}

const stopDb = async () => {
  await mongoose.disconnect()
  if (mongoServer) await mongoServer.stop()
  mongoServer = undefined
}

export { startDb, clearDb, stopDb }
