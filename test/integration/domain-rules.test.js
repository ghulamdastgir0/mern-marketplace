import {
  ownsShop,
  ownsProduct
} from '../../server/domain/ownership'
import {
  allowsOrderLineStatusTransition,
  canCancelOrderLine
} from '../../server/domain/order-line'
import { calculateChargeAmount } from '../../server/domain/charge'

test('shop and product ownership rules support IDs and populated references', () => {
  const shop = { _id: 'shop-1', owner: { _id: 'user-1' } }
  const product = { shop: { _id: 'shop-1' } }

  expect(ownsShop('user-1', shop)).toBe(true)
  expect(ownsShop('user-2', shop)).toBe(false)
  expect(ownsProduct('user-1', product, shop)).toBe(true)
  expect(ownsProduct('user-1', { shop: 'shop-2' }, shop)).toBe(false)
})

test('order-line status rules preserve transitions and prevent repeat cancellation', () => {
  const statuses = [
    'Not processed',
    'Processing',
    'Shipped',
    'Delivered',
    'Cancelled'
  ]

  expect(allowsOrderLineStatusTransition('Not processed', 'Shipped', statuses))
    .toBe(true)
  expect(allowsOrderLineStatusTransition('Not processed', 'Unknown', statuses))
    .toBe(false)
  expect(allowsOrderLineStatusTransition('Not processed', 'Cancelled', statuses))
    .toBe(false)
  expect(allowsOrderLineStatusTransition('Cancelled', 'Processing', statuses))
    .toBe(false)
  expect(canCancelOrderLine('Delivered')).toBe(true)
  expect(canCancelOrderLine('Cancelled')).toBe(false)
})

test('charge calculation returns rounded cents and rejects invalid values', () => {
  expect(calculateChargeAmount(19.99, 2)).toBe(3998)
  expect(calculateChargeAmount(0.01, 1)).toBe(1)
  expect(() => calculateChargeAmount(-1, 1)).toThrow(
    'Order item price snapshot is unavailable'
  )
})
