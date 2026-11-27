import AppError from '../errors/app-error'

const calculateChargeAmount = (unitPrice, quantity) => {
  if (
    !Number.isFinite(unitPrice) ||
    unitPrice < 0 ||
    !Number.isInteger(quantity) ||
    quantity <= 0
  ) {
    throw new AppError(400, 'Order item price snapshot is unavailable')
  }
  return Math.round(unitPrice * quantity * 100)
}

export { calculateChargeAmount }
