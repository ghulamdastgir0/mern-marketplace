import auctionService from './auction.service'

const MAINTENANCE_INTERVAL_MS = 60 * 1000

const startAuctionMaintenance = () => {
  let running = false
  const run = async () => {
    if (running) return
    running = true
    try {
      await auctionService.reconcilePendingBids()
      if (process.env.AUCTION_SETTLEMENT_ENABLED === 'true') {
        await auctionService.settleExpiredAuctions()
      }
    } catch (error) {
      console.error('Auction maintenance failed:', error)
    } finally {
      running = false
    }
  }

  run()
  return setInterval(run, MAINTENANCE_INTERVAL_MS)
}

export { startAuctionMaintenance }
