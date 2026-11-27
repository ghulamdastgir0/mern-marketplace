const allowsOrderLineStatusTransition = (
  currentStatus,
  nextStatus,
  validStatuses
) => (
  validStatuses.includes(nextStatus) &&
  currentStatus !== 'Cancelled' &&
  nextStatus !== 'Cancelled'
)

const canCancelOrderLine = (currentStatus) =>
  currentStatus !== 'Cancelled'

export { allowsOrderLineStatusTransition, canCancelOrderLine }
