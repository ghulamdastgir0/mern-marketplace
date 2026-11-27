import config from './config'
import { createApp } from './express'
import mongoose from 'mongoose'
import bidding from './controllers/bidding.controller'
import { startAuctionMaintenance } from './services/auction-maintenance'

// Connection URL
mongoose.Promise = global.Promise
mongoose.connect(config.mongoUri, { useNewUrlParser: true, useCreateIndex: true, useUnifiedTopology: true, useFindAndModify: true })
let server
let maintenanceTimer
let isShuttingDown = false

mongoose.connection.on('error', (error) => {
  if (isShuttingDown) return
  isShuttingDown = true
  console.error('MongoDB connection error:', error)
  process.exitCode = 1
  if (maintenanceTimer) clearInterval(maintenanceTimer)

  const disconnect = () => {
    mongoose.disconnect()
      .catch((disconnectError) => {
        console.error('MongoDB disconnect failed:', disconnectError)
      })
      .finally(() => process.exit(1))
  }
  if (server && server.listening) {
    server.close(disconnect)
  } else {
    disconnect()
  }
})
mongoose.connection.once('open', () => {
  maintenanceTimer = startAuctionMaintenance()
})

const app = createApp()
server = app.listen(config.port, (err) => {
  if (err) {
    console.log(err)
  }
  console.info('Server started on port %s.', config.port)
})

bidding(server)
