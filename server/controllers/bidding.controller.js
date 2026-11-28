import auctionService from '../services/auction.service'
import jwt from 'jsonwebtoken'
import config from '../config'

export default (server) => {
    const io = require('socket.io').listen(server)
    io.use((socket, next) => {
        const token = socket.handshake.query.token
        if (typeof token !== 'string') {
            return next(new Error('Authentication required'))
        }
        try {
            const identity = jwt.verify(token, config.jwtSecret)
            if (!identity || typeof identity !== 'object' || !identity._id) {
                return next(new Error('Authentication failed'))
            }
            socket.userId = identity._id
            return next()
        } catch (error) {
            // Socket.IO handshakes do not pass through Express error middleware.
            return next(new Error('Authentication failed'))
        }
    })
    io.on('connection', function(socket){
        socket.on('join auction room', data => {
            socket.join(data.room)
        })
        socket.on('leave auction room', data => {
            socket.leave(data.room)
        })
        socket.on('new bid', (data) => {
            const amount = data && data.bidInfo
              ? Number(data.bidInfo.bid)
              : NaN
            bid(amount, data && data.room, socket)
        })
    })
    const bid = async (amount, auctionId, socket) => {
        try {
          const result = await auctionService.placeBid(
            auctionId,
            amount,
            socket.userId
          )
          if (!result) {
            return socket.emit('bid rejected', {
              reason: 'Bid is not valid for this auction'
            })
          }
          return io.to(auctionId).emit(
            'new bid',
            auctionService.toPublicAuction(result)
          )
        } catch (error) {
          // Convert async bid failures into the protocol's rejection event.
          console.error('Socket bid failed:', error)
          return socket.emit('bid rejected', {
            reason: 'Bid could not be placed'
          })
        }
    }
}

