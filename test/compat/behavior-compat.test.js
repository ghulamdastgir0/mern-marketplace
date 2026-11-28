jest.mock('../../client/auth/auth-helper', () => ({
  apiFetch: jest.fn().mockResolvedValue({ ok: true })
}))

import fs from 'fs'
import os from 'os'
import path from 'path'
import express from 'express'
import request from 'supertest'
import { apiFetch } from '../../client/auth/auth-helper'
import { cancelProduct } from '../../client/order/api-order'
import { Order } from '../../server/models/order.model'
import Auction from '../../server/models/auction.model'
import Product from '../../server/models/product.model'
import { toPublicOrder } from '../../server/services/order.service'
import auctionService from '../../server/services/auction.service'
import * as bidRepository from '../../server/repositories/bid.repository'
import { startAuctionMaintenance } from '../../server/services/auction-maintenance'
import {
  parseMultipartWithMessage,
  saveWithImage
} from '../../server/utils/image.service'
import { withImageData } from '../../server/utils/image-response'
import errorHandler from '../../server/middleware/error.middleware'
const { getInitialSettlementStatus } = require(
  '../../server/migrations/phase3/settlement-status'
)

afterEach(() => {
  apiFetch.mockClear()
})

test('cancellation keeps the original shop/product URL and sends the order-line id', async () => {
  const line = { cartItemId: 'line-1', quantity: 99, status: 'Cancelled' }
  await cancelProduct({ shopId: 'shop-1', productId: 'product-1' }, {}, line)

  expect(apiFetch).toHaveBeenCalledWith(
    '/order/shop-1/cancel/product-1',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify(line)
    })
  )
})

test('order serialization retains the original populated product and shop fields', () => {
  const productId = '507f1f77bcf86cd799439011'
  const shopId = '507f1f77bcf86cd799439012'
  const order = new Order({
    products: [{
      product: productId,
      productName: 'Historical product name',
      unitPrice: 12.5,
      quantity: 2,
      shop: shopId
    }],
    customer_name: 'Buyer',
    customer_email: 'buyer@example.com',
    delivery_address: {
      street: '1 Main St',
      city: 'Town',
      zipcode: '12345',
      country: 'US'
    },
    payment_id: 'payment-1',
    user: '507f1f77bcf86cd799439013'
  })

  const response = toPublicOrder(order)
  expect(response.products[0].product._id.toString()).toBe(productId)
  expect(response.products[0].product.name).toBe('Historical product name')
  expect(response.products[0].product.price).toBe(12.5)
  expect(response.products[0].shop.toString()).toBe(shopId)
  expect(response.products[0]).not.toHaveProperty('productName')
  expect(response.products[0]).not.toHaveProperty('unitPrice')
  expect(response.payment_id).toBe('payment-1')
  expect(response).not.toHaveProperty('payment_status')
})

test('the legacy user-order list keeps product and shop references unpopulated', () => {
  const productId = '507f1f77bcf86cd799439011'
  const shopId = '507f1f77bcf86cd799439012'
  const order = new Order({
    products: [{
      product: productId,
      productName: 'Snapshot',
      unitPrice: 4,
      quantity: 1,
      shop: shopId
    }],
    customer_name: 'Buyer',
    customer_email: 'buyer@example.com',
    delivery_address: {
      street: '1 Main St',
      city: 'Town',
      zipcode: '12345',
      country: 'US'
    }
  })

  const response = toPublicOrder(order, { populateProduct: false })
  expect(response.products[0].product.toString()).toBe(productId)
  expect(response.products[0].shop.toString()).toBe(shopId)
})

test('auction serialization keeps the original bids field without settlement internals', () => {
  const bidId = '507f1f77bcf86cd799439011'
  const auction = new Auction({
    itemName: 'Auction',
    bidEnd: new Date('2024-01-03T00:00:00.000Z'),
    highestBid: 12,
    highestBidder: '507f1f77bcf86cd799439012',
    settlementStatus: 'pending',
    bids: [bidId]
  })

  const response = auctionService.toPublicAuction(auction)
  expect(response.bids[0].toString()).toBe(bidId)
  expect(response).not.toHaveProperty('highestBid')
  expect(response).not.toHaveProperty('highestBidder')
  expect(response).not.toHaveProperty('settlementStatus')
  expect(response).not.toHaveProperty('winningOrder')
})

test('auctions that ended before settlement migration start as settled', () => {
  const migrationStartedAt = new Date('2024-01-02T00:00:00.000Z')

  expect(getInitialSettlementStatus({
    bidEnd: new Date('2024-01-01T23:59:59.000Z')
  }, migrationStartedAt)).toBe('settled')
  expect(getInitialSettlementStatus({
    bidEnd: new Date('2024-01-02T00:00:01.000Z')
  }, migrationStartedAt)).toBe('pending')
})

test('stored image JSON restores the original Buffer and content-type fields', async () => {
  const previousStorageDir = process.env.IMAGE_STORAGE_DIR
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketplace-image-response-'))
  const storageKey = 'products/item/image'
  const imagePath = path.join(storageDir, 'products', 'item', 'image')
  fs.mkdirSync(path.dirname(imagePath), { recursive: true })
  fs.writeFileSync(imagePath, Buffer.from('original image bytes'))
  process.env.IMAGE_STORAGE_DIR = storageDir

  try {
    const result = await withImageData({
      _id: 'product-id',
      image: { storageKey, contentType: 'image/png' }
    })
    expect(result.image).toEqual({
      data: Buffer.from('original image bytes'),
      contentType: 'image/png'
    })
  } finally {
    if (previousStorageDir === undefined) {
      delete process.env.IMAGE_STORAGE_DIR
    } else {
      process.env.IMAGE_STORAGE_DIR = previousStorageDir
    }
    fs.rmSync(storageDir, { recursive: true, force: true })
  }
})

test('multipart rejects files beyond the original 16 MB document ceiling', async () => {
  const app = express()
  app.post('/upload', async (req, res, next) => {
    try {
      await parseMultipartWithMessage(req, 'Image could not be uploaded')
      return res.sendStatus(200)
    } catch (error) {
      return next(error)
    }
  })
  app.use(errorHandler)

  const response = await request(app)
    .post('/upload')
    .attach('image', Buffer.alloc(16 * 1024 * 1024), {
      filename: 'oversized.png',
      contentType: 'image/png'
    })

  expect(response.status).toBe(400)
  expect(response.body).toEqual({ message: 'Image could not be uploaded' })
})

test('scheduled auction settlement stays disabled unless explicitly enabled', () => {
  const previousEnabled = process.env.AUCTION_SETTLEMENT_ENABLED
  const reconcile = jest.spyOn(auctionService, 'reconcilePendingBids')
  const settle = jest.spyOn(auctionService, 'settleExpiredAuctions')
  const interval = jest.spyOn(global, 'setInterval').mockImplementation(() => 1)
  delete process.env.AUCTION_SETTLEMENT_ENABLED
  reconcile.mockResolvedValue(0)
  settle.mockResolvedValue(0)

  try {
    const timer = startAuctionMaintenance()
    expect(timer).toBe(1)
    expect(reconcile).toHaveBeenCalled()
    expect(settle).not.toHaveBeenCalled()
  } finally {
    if (previousEnabled === undefined) {
      delete process.env.AUCTION_SETTLEMENT_ENABLED
    } else {
      process.env.AUCTION_SETTLEMENT_ENABLED = previousEnabled
    }
    interval.mockRestore()
    reconcile.mockRestore()
    settle.mockRestore()
  }
})

test('pending bids are reconciled only after the in-flight window', async () => {
  const findPending = jest.spyOn(bidRepository, 'findPending').mockResolvedValue([])
  const now = Date.now()

  try {
    await expect(auctionService.reconcilePendingBids()).resolves.toBe(0)
    const staleBefore = findPending.mock.calls[0][0]
    expect(staleBefore.getTime()).toBeLessThanOrEqual(now - 5 * 60 * 1000)
    expect(staleBefore.getTime()).toBeGreaterThan(now - 5 * 60 * 1000 - 1000)
  } finally {
    findPending.mockRestore()
  }
})

test('overlapping maintenance ticks are skipped while a run is in progress', async () => {
  const previousEnabled = process.env.AUCTION_SETTLEMENT_ENABLED
  let tick
  let finishReconciliation
  process.env.AUCTION_SETTLEMENT_ENABLED = 'true'
  const interval = jest.spyOn(global, 'setInterval').mockImplementation((callback) => {
    tick = callback
    return 1
  })
  const reconcile = jest.spyOn(auctionService, 'reconcilePendingBids')
    .mockImplementation(() => new Promise((resolve) => {
      finishReconciliation = resolve
    }))
  const settle = jest.spyOn(auctionService, 'settleExpiredAuctions')
    .mockResolvedValue(0)

  try {
    startAuctionMaintenance()
    tick()
    expect(reconcile).toHaveBeenCalledTimes(1)
    finishReconciliation(0)
    await new Promise((resolve) => setImmediate(resolve))
    expect(settle).toHaveBeenCalledTimes(1)
  } finally {
    if (previousEnabled === undefined) {
      delete process.env.AUCTION_SETTLEMENT_ENABLED
    } else {
      process.env.AUCTION_SETTLEMENT_ENABLED = previousEnabled
    }
    interval.mockRestore()
    reconcile.mockRestore()
    settle.mockRestore()
  }
})

test('a failed image-backed save removes the newly written image file', async () => {
  const previousStorageDir = process.env.IMAGE_STORAGE_DIR
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketplace-image-rollback-'))
  const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketplace-image-source-'))
  const sourcePath = path.join(sourceDir, 'upload.png')
  fs.writeFileSync(sourcePath, Buffer.from('image bytes'))
  process.env.IMAGE_STORAGE_DIR = storageDir

  try {
    const product = new Product({ name: 'Image rollback', quantity: 1, price: 2 })
    await expect(saveWithImage(
      product,
      { image: { path: sourcePath, type: 'image/png' } },
      () => Promise.reject(new Error('save failed'))
    )).rejects.toThrow('save failed')

    expect(fs.existsSync(path.join(storageDir, product.image.storageKey))).toBe(false)
  } finally {
    if (previousStorageDir === undefined) {
      delete process.env.IMAGE_STORAGE_DIR
    } else {
      process.env.IMAGE_STORAGE_DIR = previousStorageDir
    }
    fs.rmSync(storageDir, { recursive: true, force: true })
    fs.rmSync(sourceDir, { recursive: true, force: true })
  }
})
