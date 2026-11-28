const getInitialSettlementStatus = (auction, migrationStartedAt) => {
  const bidEnd = auction.bidEnd && new Date(auction.bidEnd)
  return bidEnd && bidEnd <= migrationStartedAt ? 'settled' : 'pending'
}

module.exports = { getInitialSettlementStatus }
