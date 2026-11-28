import http from 'http'
import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import formidable from 'formidable'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import request from 'supertest'
import socketClient from 'socket.io-client'
import Auction from '../../server/models/auction.model'
import { Order } from '../../server/models/order.model'
import Product from '../../server/models/product.model'
import Shop from '../../server/models/shop.model'
import User from '../../server/models/user.model'
import Bid from '../../server/models/bid.model'
import * as auctionRepository from '../../server/repositories/auction.repository'
import bidding from '../../server/controllers/bidding.controller'
import auctionService from '../../server/services/auction.service'
import * as userService from '../../server/services/user.service'
import { startAuctionMaintenance } from '../../server/services/auction-maintenance'
import { startDb, clearDb, stopDb } from '../helpers/db'
import buildApp from '../helpers/app'
import createUser from '../helpers/auth'
import createFakePaymentGateway from '../helpers/payment'
import { attachImage } from '../../server/utils/image.service'

let app
let paymentGateway

beforeAll(async () => {
  await startDb()
})

beforeEach(() => {
  paymentGateway = createFakePaymentGateway()
  app = buildApp(paymentGateway)
})

afterEach(async () => {
  await clearDb()
})

afterAll(async () => {
  await stopDb()
})

test('legacy password login rehashes the password for future bcrypt checks', async () => {
  const salt = 'legacy-salt'
  const password = 'legacy-password'
  const legacyHash = crypto.createHmac('sha1', salt).update(password).digest('hex')
  const { user } = await createUser({
    name: 'Legacy User',
    email: 'legacy-login@example.com',
    password
  })
  user._password = undefined
  user.hashed_password = legacyHash
  user.salt = salt
  await user.save()

  const signin = await request(app)
    .post('/auth/signin')
    .send({ email: user.email, password })

  expect(signin.status).toBe(200)
  const migratedUser = await User.findById(user.id)
  expect(migratedUser.hashed_password).not.toBe(legacyHash)
  expect(migratedUser.hashed_password).toMatch(/^\$2/)
  expect(migratedUser.salt).toBeFalsy()
  await expect(userService.authenticate(migratedUser, password)).resolves.toBe(true)
})

test('new passwords are stored as bcrypt hashes', async () => {
  const { user } = await createUser({ email: 'bcrypt-user@example.com' })

  expect(user.hashed_password).toMatch(/^\$2/)
  await expect(userService.authenticate(user, 'password123')).resolves.toBe(true)
})

test('sign-in preserves the user-not-found response', async () => {
  const response = await request(app)
    .post('/auth/signin')
    .send({ email: 'missing-user@example.com', password: 'password123' })

  expect(response.status).toBe(401)
  expect(response.body).toEqual({ error: 'User not found' })
})

test('sign-in preserves the invalid-credentials response', async () => {
  const { user } = await createUser({ email: 'wrong-password@example.com' })
  const response = await request(app)
    .post('/auth/signin')
    .send({ email: user.email, password: 'incorrect-password' })

  expect(response.status).toBe(401)
  expect(response.body).toEqual({ error: "Email and password don't match." })
})

test('sign-in maps unexpected errors to its established response', async () => {
  const findByEmail = jest.spyOn(userService, 'findByEmail')
    .mockRejectedValue(new Error('database unavailable'))

  try {
    const response = await request(app)
      .post('/auth/signin')
      .send({ email: 'error-user@example.com', password: 'password123' })

    expect(response.status).toBe(401)
    expect(response.body).toEqual({ error: 'Could not sign in' })
  } finally {
    findByEmail.mockRestore()
  }
})

test('sign-in token expires unlike the original non-expiring token', async () => {
  const { user } = await createUser({
    email: 'signin@example.com',
    password: 'password123'
  })

  const signin = await request(app)
    .post('/auth/signin')
    .send({ email: user.email, password: 'password123' })

  expect(signin.status).toBe(200)
  expect(signin.body.token).toEqual(expect.any(String))
  const decoded = jwt.decode(signin.body.token)
  expect(decoded.exp - decoded.iat).toBe(7 * 24 * 60 * 60)
  expect(signin.headers['set-cookie'][0]).toContain('Max-Age=604800')

  const protectedResponse = await request(app).get(`/api/users/${user.id}`)
  expect(protectedResponse.status).toBe(401)
})

test('protected REST requests require Bearer authentication', async () => {
  const { user } = await createUser({ email: 'bearer-auth@example.com' })
  const signin = await request(app)
    .post('/auth/signin')
    .send({ email: user.email, password: 'password123' })

  const bearerResponse = await request(app)
    .get(`/api/users/${user.id}`)
    .set('Authorization', `Bearer ${signin.body.token}`)
  expect(bearerResponse.status).toBe(200)

  const cookieResponse = await request(app)
    .get(`/api/users/${user.id}`)
    .set('Cookie', signin.headers['set-cookie'])
  expect(cookieResponse.status).toBe(401)
})

test('shop owner can create, update and delete a shop; another user cannot edit it', async () => {
  const owner = await createUser({ email: 'shop-owner@example.com' })
  const stranger = await createUser({ email: 'shop-stranger@example.com' })

  const created = await request(app)
    .post(`/api/shops/by/${owner.user.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('name', 'Owner Shop')

  expect(created.status).toBe(200)
  const shopId = created.body._id

  const denied = await request(app)
    .put(`/api/shops/${shopId}`)
    .set('Authorization', `Bearer ${stranger.token}`)
    .field('name', 'Changed by stranger')
  expect(denied.status).toBe(403)

  const updated = await request(app)
    .put(`/api/shops/${shopId}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('description', 'Updated description')
  expect(updated.status).toBe(200)
  expect(updated.body.description).toBe('Updated description')

  const deleted = await request(app)
    .delete(`/api/shops/${shopId}`)
    .set('Authorization', `Bearer ${owner.token}`)
  expect(deleted.status).toBe(200)
  expect(await Shop.findById(shopId)).toBeNull()
})

test('multipart parse failures retain the original create and update response bodies', async () => {
  const owner = await createUser({ email: 'upload-owner@example.com' })
  const shop = await Shop.create({ name: 'Upload Shop', owner: owner.user._id })
  const product = await Product.create({
    name: 'Upload Product',
    quantity: 2,
    price: 5,
    shop: shop._id
  })
  const auction = await Auction.create({
    itemName: 'Upload Auction',
    bidEnd: new Date(Date.now() + 60_000),
    seller: owner.user._id
  })
  const parseSpy = jest.spyOn(formidable.IncomingForm.prototype, 'parse')
    .mockImplementation(function (req, callback) {
      callback(new Error('parse failure'))
    })

  try {
    const cases = [
      [request(app).post(`/api/shops/by/${owner.user.id}`), 'Image could not be uploaded'],
      [request(app).post(`/api/products/by/${shop.id}`), 'Image could not be uploaded'],
      [request(app).post(`/api/auctions/by/${owner.user.id}`), 'Image could not be uploaded'],
      [request(app).put(`/api/shops/${shop.id}`), 'Photo could not be uploaded'],
      [request(app).put(`/api/product/${shop.id}/${product.id}`), 'Photo could not be uploaded'],
      [request(app).put(`/api/auctions/${auction.id}`), 'Photo could not be uploaded']
    ]

    for (const [call, message] of cases) {
      const response = await call
        .set('Authorization', `Bearer ${owner.token}`)
        .field('name', 'Updated')
      expect(response.status).toBe(400)
      expect(response.body).toEqual({ message })
    }
  } finally {
    parseSpy.mockRestore()
  }
})

test('checkout rejects insufficient stock instead of the original unconditional decrement', async () => {
  const buyer = await createUser({ email: 'stock-shortage@example.com', seller: false })
  const shop = await Shop.create({ name: 'Limited Stock Shop', owner: buyer.user._id })
  const product = await Product.create({
    name: 'Limited Stock Product',
    quantity: 3,
    price: 5,
    shop: shop._id
  })
  const unavailableProduct = await Product.create({
    name: 'Unavailable Product',
    quantity: 1,
    price: 5,
    shop: shop._id
  })

  const response = await request(app)
    .post(`/api/orders/${buyer.user.id}`)
    .set('Authorization', `Bearer ${buyer.token}`)
    .send({
      token: 'tok_stock_shortage',
      order: {
        products: [
          { product: { _id: product.id }, quantity: 1, shop: shop.id },
          { product: { _id: product.id }, quantity: 1, shop: shop.id },
          { product: { _id: unavailableProduct.id }, quantity: 2, shop: shop.id }
        ],
        customer_name: 'Stock Buyer',
        customer_email: buyer.user.email,
        delivery_address: {
          street: '1 Test St',
          city: 'Testville',
          zipcode: '12345',
          country: 'US'
        }
      }
    })

  expect(response.status).toBe(400)
  expect(response.body.error).toMatch(/insufficient stock/i)
  expect(await Order.countDocuments({ user: buyer.user._id })).toBe(0)
  expect((await Product.findById(product.id)).quantity).toBe(3)
  expect((await Product.findById(unavailableProduct.id)).quantity).toBe(1)
})

test('checkout restores stock when order persistence fails', async () => {
  const buyer = await createUser({ email: 'order-save-failure@example.com', seller: false })
  const shop = await Shop.create({ name: 'Rollback Shop', owner: buyer.user._id })
  const product = await Product.create({
    name: 'Rollback Product',
    quantity: 3,
    price: 5,
    shop: shop._id
  })

  const response = await request(app)
    .post(`/api/orders/${buyer.user.id}`)
    .set('Authorization', `Bearer ${buyer.token}`)
    .send({
      token: 'tok_order_failure',
      order: {
        products: [{ product: { _id: product.id }, quantity: 2, shop: shop.id }],
        customer_name: '',
        customer_email: buyer.user.email,
        delivery_address: {
          street: '1 Test St',
          city: 'Testville',
          zipcode: '12345',
          country: 'US'
        }
      }
    })

  expect(response.status).toBe(400)
  expect(await Order.countDocuments({ user: buyer.user._id })).toBe(0)
  expect((await Product.findById(product.id)).quantity).toBe(3)
})

test('order placement invokes the fake customer gateway and creates an order', async () => {
  const { user, token } = await createUser({ email: 'buyer@example.com' })
  const shop = await Shop.create({ name: 'Order Shop', owner: user._id })
  const product = await Product.create({
    name: 'Order Product',
    quantity: 3,
    price: 12.5,
    shop: shop._id
  })
  const response = await request(app)
    .post(`/api/orders/${user.id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({
      token: 'tok_test',
      order: {
        products: [{
          product: { _id: product.id },
          quantity: 1,
          shop: shop.id
        }],
        customer_name: 'Test Buyer',
        customer_email: user.email,
        delivery_address: {
          street: '1 Test St',
          city: 'Testville',
          zipcode: '12345',
          country: 'US'
        }
      }
    })

  expect(response.status).toBe(200)
  expect(response.body._id).toBeTruthy()
  expect(paymentGateway.createOrUpdateCustomer).toHaveBeenCalledWith({
    customerId: undefined,
    email: user.email,
    token: 'tok_test'
  })
  expect(await Order.findById(response.body._id)).not.toBeNull()
  expect((await Product.findById(product.id)).quantity).toBe(2)
})

test('checkout cannot claim an auction order to omit shipping details', async () => {
  const buyer = await createUser({ email: 'auction-checkout-buyer@example.com' })
  const shop = await Shop.create({ name: 'Auction Checkout Shop', owner: buyer.user._id })
  const product = await Product.create({
    name: 'Auction Checkout Product',
    quantity: 2,
    price: 8,
    shop: shop._id
  })
  const auction = await Auction.create({
    itemName: 'Unrelated Auction',
    bidEnd: new Date(Date.now() + 60_000),
    seller: buyer.user._id
  })

  const response = await request(app)
    .post(`/api/orders/${buyer.user.id}`)
    .set('Authorization', `Bearer ${buyer.token}`)
    .send({
      token: 'tok_auction_spoof',
      order: {
        auction: auction.id,
        payment_status: 'paid',
        products: [{ product: product.id, quantity: 1, shop: shop.id }],
        customer_name: buyer.user.name,
        customer_email: buyer.user.email
      }
    })

  expect(response.status).toBe(400)
  expect(await Order.countDocuments({ user: buyer.user._id })).toBe(0)
  expect((await Product.findById(product.id)).quantity).toBe(2)
})

test('orders snapshot name and price instead of following the original live product reference', async () => {
  const buyer = await createUser({ email: 'snapshot-buyer@example.com', seller: false })
  const owner = await createUser({ email: 'snapshot-owner@example.com' })
  owner.user.stripe_seller = { stripe_user_id: 'acct_snapshot' }
  await owner.user.save()
  const shop = await Shop.create({ name: 'Snapshot Shop', owner: owner.user._id })
  const product = await Product.create({
    name: 'Original Product Name',
    quantity: 3,
    price: 19.99,
    shop: shop._id
  })

  const placement = await request(app)
    .post(`/api/orders/${buyer.user.id}`)
    .set('Authorization', `Bearer ${buyer.token}`)
    .send({
      token: 'tok_snapshot',
      order: {
        products: [{
          product: { _id: product.id },
          quantity: 2,
          shop: shop.id,
          productName: 'Forged Name',
          unitPrice: 0.01
        }],
        customer_name: 'Snapshot Buyer',
        customer_email: buyer.user.email,
        delivery_address: {
          street: '1 Test St',
          city: 'Testville',
          zipcode: '12345',
          country: 'US'
        }
      }
    })

  expect(placement.status).toBe(200)
  expect(placement.body.products[0].product).toBe(product.id)
  expect(placement.body.products[0]).not.toHaveProperty('productName')
  expect(placement.body.products[0]).not.toHaveProperty('unitPrice')
  expect(placement.body).not.toHaveProperty('payment_status')
  const savedOrder = await Order.findById(placement.body._id)
  expect(savedOrder.products[0].productName).toBe('Original Product Name')
  expect(savedOrder.products[0].unitPrice).toBe(19.99)

  await Product.updateOne(
    { _id: product._id },
    { $set: { name: 'Changed Product Name', price: 99.99 } }
  )

  const orderDetail = await request(app)
    .get(`/api/order/${savedOrder.id}`)
    .set('Authorization', `Bearer ${buyer.token}`)
  expect(orderDetail.body).toHaveProperty('payment_id')
  expect(orderDetail.body).toHaveProperty('delivery_address')
  expect(orderDetail.body).toHaveProperty('user')
  expect(orderDetail.body).toHaveProperty('created')
  expect(orderDetail.body.products[0].product.name).toBe('Original Product Name')
  expect(orderDetail.body.products[0].product.price).toBe(19.99)
  expect(orderDetail.body.products[0].shop.name).toBe('Snapshot Shop')
  expect(orderDetail.body.products[0].status).toBe('Not processed')

  const userOrders = await request(app)
    .get(`/api/orders/user/${buyer.user.id}`)
    .set('Authorization', `Bearer ${buyer.token}`)
  expect(userOrders.status).toBe(200)
  expect(userOrders.body[0].products[0].product).toBe(product.id)
  expect(userOrders.body[0].products[0].shop).toBe(shop.id)

  const charge = await request(app)
    .put(`/api/order/${savedOrder.id}/charge/${owner.user.id}/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .send({
      cartItemId: savedOrder.products[0].id,
      status: 'Processing',
      amount: 1
    })

  expect(charge.status).toBe(200)
  expect(paymentGateway.createCharge).toHaveBeenCalledWith({
    amount: 3998,
    customerId: savedOrder.payment_id,
    stripeAccountId: 'acct_snapshot'
  })
})

test('Stripe OAuth middleware waits and persists the exchanged account', async () => {
  const { user, token } = await createUser({ email: 'stripe-oauth@example.com' })

  const response = await request(app)
    .put(`/api/stripe_auth/${user.id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ stripe: 'oauth-code' })

  expect(response.status).toBe(200)
  expect(paymentGateway.exchangeOAuthCode).toHaveBeenCalledWith('oauth-code')
  expect((await User.findById(user.id)).stripe_seller).toEqual({
    stripe_user_id: 'acct_test'
  })
})

test('payment customer failures return the established payment error and are logged', async () => {
  const { user, token } = await createUser({ email: 'payment-customer@example.com' })
  user.stripe_customer = 'cus_existing'
  await user.save()
  paymentGateway.createOrUpdateCustomer.mockRejectedValue(new Error('provider failed'))
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})

  try {
    const response = await request(app)
      .post(`/api/orders/${user.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ token: 'tok_test', order: { products: [] } })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Could not update charge details' })
    expect(log).toHaveBeenCalled()
  } finally {
    log.mockRestore()
  }
})

test('payment charge failures return a clear error and are logged', async () => {
  const { user, token } = await createUser({ email: 'payment-charge@example.com' })
  user.stripe_seller = { stripe_user_id: 'acct_test' }
  await user.save()
  const shop = await Shop.create({ name: 'Charge Shop', owner: user._id })
  const product = await Product.create({
    name: 'Charge Product',
    quantity: 1,
    price: 20,
    shop: shop._id
  })
  const order = await Order.create({
    products: [{
      product: product._id,
      productName: product.name,
      unitPrice: product.price,
      shop: shop._id,
      quantity: 1
    }],
    customer_name: 'Charge Buyer',
    customer_email: 'buyer@example.com',
    delivery_address: {
      street: '1 Test St',
      city: 'Testville',
      zipcode: '12345',
      country: 'US'
    },
    payment_id: 'cus_test',
    user: user._id
  })
  paymentGateway.createCharge.mockRejectedValue(new Error('provider failed'))
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})

  try {
    const response = await request(app)
      .put(`/api/order/${order.id}/charge/${user.id}/${shop.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ amount: 1, cartItemId: order.products[0].id, status: 'Processing' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Could not create charge' })
    expect(log).toHaveBeenCalled()
  } finally {
    log.mockRestore()
  }
})

test('charge uses saved price instead of the original client-supplied amount', async () => {
  const { user, token } = await createUser({ email: 'server-price@example.com' })
  user.stripe_seller = { stripe_user_id: 'acct_price' }
  await user.save()
  const shop = await Shop.create({ name: 'Price Shop', owner: user._id })
  const product = await Product.create({
    name: 'Priced Product',
    quantity: 3,
    price: 19.99,
    shop: shop._id
  })
  const order = await Order.create({
    products: [{
      product: product._id,
      productName: product.name,
      unitPrice: product.price,
      shop: shop._id,
      quantity: 2
    }],
    customer_name: 'Price Buyer',
    customer_email: 'buyer@example.com',
    delivery_address: {
      street: '1 Test St',
      city: 'Testville',
      zipcode: '12345',
      country: 'US'
    },
    payment_id: 'cus_price',
    user: user._id
  })

  const response = await request(app)
    .put(`/api/order/${order.id}/charge/${user.id}/${shop.id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ amount: 1, cartItemId: order.products[0].id, status: 'Processing' })

  expect(response.status).toBe(200)
  expect(paymentGateway.createCharge).toHaveBeenCalledWith({
    amount: 3998,
    customerId: 'cus_price',
    stripeAccountId: 'acct_price'
  })
})

test('charge rejects an order line that belongs to a different shop', async () => {
  const { user: sellerA } = await createUser({ email: 'line-shop-a@example.com' })
  const { user: sellerB, token } = await createUser({ email: 'line-shop-b@example.com' })
  sellerB.stripe_seller = { stripe_user_id: 'acct_shop_b' }
  await sellerB.save()
  const shopA = await Shop.create({ name: 'Line Shop A', owner: sellerA._id })
  const shopB = await Shop.create({ name: 'Line Shop B', owner: sellerB._id })
  const product = await Product.create({
    name: 'Line Product',
    quantity: 1,
    price: 30,
    shop: shopA._id
  })
  const order = await Order.create({
    products: [{
      product: product._id,
      productName: product.name,
      unitPrice: product.price,
      shop: shopA._id,
      quantity: 1
    }],
    customer_name: 'Line Buyer',
    customer_email: 'buyer@example.com',
    delivery_address: {
      street: '1 Test St',
      city: 'Testville',
      zipcode: '12345',
      country: 'US'
    },
    payment_id: 'cus_line',
    user: sellerA._id
  })

  const response = await request(app)
    .put(`/api/order/${order.id}/charge/${sellerB.id}/${shopB.id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ amount: 1, cartItemId: order.products[0].id, status: 'Processing' })

  expect(response.status).toBe(400)
  expect(paymentGateway.createCharge).not.toHaveBeenCalled()
})

test('charge rejects a Stripe profile that is not the charged shop owner', async () => {
  const owner = await createUser({ email: 'charge-owner-check@example.com' })
  const otherUser = await createUser({ email: 'charge-other-profile@example.com' })
  otherUser.user.stripe_seller = { stripe_user_id: 'acct_other' }
  await otherUser.user.save()
  const shop = await Shop.create({ name: 'Owner Checked Shop', owner: owner.user._id })
  const product = await Product.create({
    name: 'Owner Checked Product',
    quantity: 1,
    price: 7,
    shop: shop._id
  })
  const order = await Order.create({
    products: [{
      product: product._id,
      productName: product.name,
      unitPrice: product.price,
      shop: shop._id,
      quantity: 1
    }],
    customer_name: 'Charge Buyer',
    customer_email: 'charge-owner-check-buyer@example.com',
    delivery_address: {
      street: '1 Test St',
      city: 'Testville',
      zipcode: '12345',
      country: 'US'
    },
    payment_id: 'cus_owner_check',
    user: owner.user._id
  })

  const response = await request(app)
    .put(`/api/order/${order.id}/charge/${otherUser.user.id}/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .send({ cartItemId: order.products[0].id, status: 'Processing' })

  expect(response.status).toBe(403)
  expect(response.body).toEqual({ error: 'User is not authorized' })
  expect(paymentGateway.createCharge).not.toHaveBeenCalled()
})

test('order list and placement reject identities allowed by the original weak checks', async () => {
  const target = await createUser({ email: 'order-target@example.com' })
  const caller = await createUser({ email: 'order-caller@example.com' })
  const shop = await Shop.create({ name: 'Guarded Shop', owner: target.user._id })
  const product = await Product.create({
    name: 'Guarded Product',
    quantity: 3,
    price: 10,
    shop: shop._id
  })

  const listResponse = await request(app)
    .get(`/api/orders/user/${target.user.id}`)
    .set('Authorization', `Bearer ${caller.token}`)
  expect(listResponse.status).toBe(403)

  const placementResponse = await request(app)
    .post(`/api/orders/${target.user.id}`)
    .set('Authorization', `Bearer ${caller.token}`)
    .send({
      token: 'tok_test',
      order: {
        products: [{ product: { _id: product.id }, quantity: 1, shop: shop.id }],
        customer_name: 'Other User',
        customer_email: caller.user.email,
        delivery_address: {
          street: '1 Test St',
          city: 'Testville',
          zipcode: '12345',
          country: 'US'
        }
      }
    })
  expect(placementResponse.status).toBe(403)
  expect(paymentGateway.createOrUpdateCustomer).not.toHaveBeenCalled()
})

test('order detail is private instead of the original unauthenticated read', async () => {
  const buyer = await createUser({ email: 'order-buyer@example.com' })
  const owner = await createUser({ email: 'order-shop-owner@example.com' })
  const stranger = await createUser({ email: 'order-stranger@example.com' })
  const shop = await Shop.create({ name: 'Private Order Shop', owner: owner.user._id })
  const product = await Product.create({
    name: 'Private Order Product',
    quantity: 1,
    price: 15,
    shop: shop._id
  })
  const order = await Order.create({
    products: [{
      product: product._id,
      productName: product.name,
      unitPrice: product.price,
      shop: shop._id,
      quantity: 1
    }],
    customer_name: 'Private Buyer',
    customer_email: buyer.user.email,
    delivery_address: {
      street: '1 Test St',
      city: 'Testville',
      zipcode: '12345',
      country: 'US'
    },
    payment_id: 'cus_private',
    user: buyer.user._id
  })

  const anonymousResponse = await request(app).get(`/api/order/${order.id}`)
  expect(anonymousResponse.status).toBe(401)

  const strangerResponse = await request(app)
    .get(`/api/order/${order.id}`)
    .set('Authorization', `Bearer ${stranger.token}`)
  expect(strangerResponse.status).toBe(403)

  const buyerResponse = await request(app)
    .get(`/api/order/${order.id}`)
    .set('Authorization', `Bearer ${buyer.token}`)
  expect(buyerResponse.status).toBe(200)
  expect(buyerResponse.body._id).toBe(order.id)

  const ownerResponse = await request(app)
    .get(`/api/order/${order.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
  expect(ownerResponse.status).toBe(200)
})

test('order status updates reject cross-shop and invalid values accepted by the original handler', async () => {
  const buyer = await createUser({ email: 'status-buyer@example.com' })
  const ownerA = await createUser({ email: 'status-owner-a@example.com' })
  const ownerB = await createUser({ email: 'status-owner-b@example.com' })
  const shopA = await Shop.create({ name: 'Status Shop A', owner: ownerA.user._id })
  const shopB = await Shop.create({ name: 'Status Shop B', owner: ownerB.user._id })
  const product = await Product.create({
    name: 'Status Product',
    quantity: 1,
    price: 10,
    shop: shopA._id
  })
  const order = await Order.create({
    products: [{
      product: product._id,
      productName: product.name,
      unitPrice: product.price,
      shop: shopA._id,
      quantity: 1
    }],
    customer_name: 'Status Buyer',
    customer_email: buyer.user.email,
    delivery_address: {
      street: '1 Test St',
      city: 'Testville',
      zipcode: '12345',
      country: 'US'
    },
    payment_id: 'cus_status',
    user: buyer.user._id
  })
  const cartItemId = order.products[0].id

  const wrongShopResponse = await request(app)
    .put(`/api/order/status/${shopB.id}`)
    .set('Authorization', `Bearer ${ownerB.token}`)
    .send({ cartItemId, status: 'Processing' })
  expect(wrongShopResponse.status).toBe(404)
  expect((await Order.findById(order.id)).products[0].status).toBe('Not processed')

  const invalidStatusResponse = await request(app)
    .put(`/api/order/status/${shopA.id}`)
    .set('Authorization', `Bearer ${ownerA.token}`)
    .send({ cartItemId, status: 'Hacked' })
  expect(invalidStatusResponse.status).toBe(400)
  expect((await Order.findById(order.id)).products[0].status).toBe('Not processed')
})

test('cancellation derives restock quantity from the saved line, not the original request body', async () => {
  const owner = await createUser({ email: 'cancel-owner@example.com' })
  const shop = await Shop.create({ name: 'Cancel Shop', owner: owner.user._id })
  const product = await Product.create({
    name: 'Cancel Product',
    quantity: 2,
    price: 4,
    shop: shop._id
  })
  const order = await Order.create({
    products: [{
      product: product._id,
      productName: product.name,
      unitPrice: product.price,
      shop: shop._id,
      quantity: 1
    }],
    customer_name: 'Cancel Buyer',
    customer_email: 'cancel-buyer@example.com',
    delivery_address: {
      street: '1 Test St',
      city: 'Testville',
      zipcode: '12345',
      country: 'US'
    },
    payment_id: 'cus_cancel',
    user: owner.user._id
  })

  const response = await request(app)
    .put(`/api/order/${shop.id}/cancel/${product.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .send({
      quantity: 99,
      cartItemId: order.products[0].id,
      status: 'Cancelled'
    })

  expect(response.status).toBe(200)
  expect((await Product.findById(product.id)).quantity).toBe(3)
  expect((await Order.findById(order.id)).products[0].status).toBe('Cancelled')

  const repeatedCancellation = await request(app)
    .put(`/api/order/${shop.id}/cancel/${product.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .send({
      quantity: 99,
      cartItemId: order.products[0].id,
      status: 'Cancelled'
    })
  expect(repeatedCancellation.status).toBe(400)
  expect((await Product.findById(product.id)).quantity).toBe(3)

  const statusAfterCancellation = await request(app)
    .put(`/api/order/status/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .send({ cartItemId: order.products[0].id, status: 'Shipped' })
  expect(statusAfterCancellation.status).toBe(404)
  expect((await Product.findById(product.id)).quantity).toBe(3)
})

test('catalogue and order routes cover authenticated and public success paths', async () => {
  const owner = await createUser({ email: 'route-owner@example.com' })
  const buyer = await createUser({
    email: 'route-buyer@example.com',
    seller: false
  })
  const stranger = await createUser({ email: 'route-stranger@example.com' })
  owner.user.stripe_seller = { stripe_user_id: 'acct_route' }
  await owner.user.save()

  const shop = await Shop.create({
    name: 'Route Shop',
    owner: owner.user._id,
    image: { data: Buffer.from('shop image'), contentType: 'image/png' }
  })
  const product = await Product.create({
    name: 'Route Product',
    category: 'Route Category',
    quantity: 8,
    price: 10,
    shop: shop._id,
    image: { data: Buffer.from('product image'), contentType: 'image/png' }
  })
  await Product.create({
    name: 'Related Route Product',
    category: 'Route Category',
    quantity: 4,
    price: 5,
    shop: shop._id
  })
  const auction = new Auction({
    itemName: 'Route Auction',
    bidStart: new Date(Date.now() - 60_000),
    bidEnd: new Date(Date.now() + 60_000),
    seller: owner.user._id,
    image: { data: Buffer.from('auction image'), contentType: 'image/png' }
  })
  const routeBid = await Bid.create({
    auction: auction._id,
    bidder: buyer.user._id,
    bid: 15,
    time: new Date(),
    status: 'accepted'
  })
  auction.bids = [routeBid._id]
  auction.highestBid = 15
  auction.highestBidder = buyer.user._id
  await auction.save()
  const order = await Order.create({
    products: [{
      product: product._id,
      productName: product.name,
      unitPrice: product.price,
      shop: shop._id,
      quantity: 2
    }],
    customer_name: 'Route Buyer',
    customer_email: buyer.user.email,
    delivery_address: {
      street: '1 Test St',
      city: 'Testville',
      zipcode: '12345',
      country: 'US'
    },
    payment_id: 'cus_route',
    user: buyer.user._id
  })

  const protectedRoutes = [
    ['get', '/api/users'],
    ['get', `/api/users/${owner.user.id}`],
    ['put', `/api/users/${owner.user.id}`],
    ['delete', `/api/users/${owner.user.id}`],
    ['put', `/api/stripe_auth/${owner.user.id}`],
    ['post', `/api/shops/by/${owner.user.id}`],
    ['get', `/api/shops/by/${owner.user.id}`],
    ['put', `/api/shops/${shop.id}`],
    ['delete', `/api/shops/${shop.id}`],
    ['post', `/api/products/by/${shop.id}`],
    ['put', `/api/product/${shop.id}/${product.id}`],
    ['delete', `/api/product/${shop.id}/${product.id}`],
    ['post', `/api/orders/${buyer.user.id}`],
    ['get', `/api/orders/shop/${shop.id}`],
    ['get', `/api/orders/user/${buyer.user.id}`],
    ['put', `/api/order/status/${shop.id}`],
    ['put', `/api/order/${shop.id}/cancel/${product.id}`],
    ['put', `/api/order/${order.id}/charge/${owner.user.id}/${shop.id}`],
    ['get', `/api/order/${order.id}`],
    ['post', `/api/auctions/by/${owner.user.id}`],
    ['get', `/api/auctions/by/${owner.user.id}`],
    ['put', `/api/auctions/${auction.id}`],
    ['delete', `/api/auctions/${auction.id}`]
  ]
  for (const [method, path] of protectedRoutes) {
    const response = await request(app)[method](path)
    expect(response.status).toBe(401)
  }

  const createdUser = await request(app)
    .post('/api/users')
    .send({
      name: 'Route Created User',
      email: 'route-created@example.com',
      password: 'password123'
    })
  expect(createdUser.status).toBe(200)
  expect((await request(app).get('/auth/signout')).status).toBe(200)
  expect((await request(app).get('/api/shops')).status).toBe(200)
  expect((await request(app).get(`/api/shop/${shop.id}`)).status).toBe(200)
  expect((await request(app).get(`/api/shops/logo/${shop.id}`)).status).toBe(200)
  expect((await request(app).get('/api/shops/defaultphoto')).status).toBe(200)
  expect((await request(app).get(`/api/products/by/${shop.id}`)).status).toBe(200)
  expect((await request(app).get('/api/products/latest')).status).toBe(200)
  expect((await request(app).get(`/api/products/related/${product.id}`)).status).toBe(200)
  expect((await request(app).get('/api/products/categories')).status).toBe(200)
  expect((await request(app).get('/api/products')).status).toBe(200)
  expect((await request(app).get(`/api/products/${product.id}`)).status).toBe(200)
  expect((await request(app).get(`/api/product/image/${product.id}`)).status).toBe(200)
  expect((await request(app).get('/api/product/defaultphoto')).status).toBe(200)
  expect((await request(app).get('/api/auctions')).status).toBe(200)
  expect((await request(app).get(`/api/auction/${auction.id}`)).status).toBe(200)
  expect((await request(app).get(`/api/auctions/image/${auction.id}`)).status).toBe(200)
  expect((await request(app).get('/api/auctions/defaultphoto')).status).toBe(200)

  expect((await request(app)
    .get('/api/users')
    .set('Authorization', `Bearer ${owner.token}`)).status).toBe(200)
  expect((await request(app)
    .get(`/api/auctions/bid/${buyer.user.id}`)).status).toBe(200)
  expect((await request(app)
    .get(`/api/auctions/by/${owner.user.id}`)
    .set('Authorization', `Bearer ${owner.token}`)).status).toBe(200)
  expect((await request(app)
    .get(`/api/shops/by/${owner.user.id}`)
    .set('Authorization', `Bearer ${owner.token}`)).status).toBe(200)
  expect((await request(app)
    .get(`/api/orders/shop/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)).status).toBe(200)
  expect((await request(app)
    .get(`/api/orders/user/${buyer.user.id}`)
    .set('Authorization', `Bearer ${buyer.token}`)).status).toBe(200)
  expect((await request(app)
    .get(`/api/order/${order.id}`)
    .set('Authorization', `Bearer ${buyer.token}`)).status).toBe(200)
  expect((await request(app).get('/api/order/status_values')).status).toBe(200)

  const ownerUpdate = await request(app)
    .put(`/api/shops/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('description', 'Updated route description')
  expect(ownerUpdate.status).toBe(200)
  const deniedUpdate = await request(app)
    .put(`/api/shops/${shop.id}`)
    .set('Authorization', `Bearer ${stranger.token}`)
    .field('description', 'Unauthorized route update')
  expect(deniedUpdate.status).toBe(403)

  const createdShop = await request(app)
    .post(`/api/shops/by/${owner.user.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('name', 'Created Route Shop')
  expect(createdShop.status).toBe(200)
  expect((await request(app)
    .delete(`/api/shops/${createdShop.body._id}`)
    .set('Authorization', `Bearer ${owner.token}`)).status).toBe(200)

  const createdProduct = await request(app)
    .post(`/api/products/by/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('name', 'Created Route Product')
    .field('quantity', '2')
    .field('price', '3')
  expect(createdProduct.status).toBe(200)
  expect((await request(app)
    .put(`/api/product/${shop.id}/${createdProduct.body._id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('description', 'Updated route product')).status).toBe(200)
  expect((await request(app)
    .delete(`/api/product/${shop.id}/${createdProduct.body._id}`)
    .set('Authorization', `Bearer ${owner.token}`)).status).toBe(200)

  const createdAuction = await request(app)
    .post(`/api/auctions/by/${owner.user.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('itemName', 'Created Route Auction')
    .field('bidStart', new Date(Date.now() - 60_000).toISOString())
    .field('bidEnd', new Date(Date.now() + 60_000).toISOString())
  expect(createdAuction.status).toBe(200)
  expect((await request(app)
    .put(`/api/auctions/${createdAuction.body._id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('description', 'Updated route auction')).status).toBe(200)
  expect((await request(app)
    .delete(`/api/auctions/${createdAuction.body._id}`)
    .set('Authorization', `Bearer ${owner.token}`)).status).toBe(200)

  const cartItemId = order.products[0].id
  expect((await request(app)
    .put(`/api/order/status/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .send({ cartItemId, status: 'Processing' })).status).toBe(200)
  expect((await request(app)
    .put(`/api/order/${shop.id}/cancel/${product.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .send({ quantity: 2, cartItemId, status: 'Cancelled' })).status).toBe(200)
  const cancelledItemCharge = await request(app)
    .put(`/api/order/${order.id}/charge/${owner.user.id}/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .send({ cartItemId, status: 'Shipped' })
  expect(cancelledItemCharge.status).toBe(400)
  expect(paymentGateway.createCharge).not.toHaveBeenCalled()

  const placedOrder = await request(app)
    .post(`/api/orders/${buyer.user.id}`)
    .set('Authorization', `Bearer ${buyer.token}`)
    .send({
      token: 'tok_route',
      order: {
        products: [{ product: { _id: product.id }, quantity: 1, shop: shop.id }],
        customer_name: 'Route Buyer',
        customer_email: buyer.user.email,
        delivery_address: {
          street: '1 Test St',
          city: 'Testville',
          zipcode: '12345',
          country: 'US'
        }
      }
    })
  expect(placedOrder.status).toBe(200)

  const updatedUser = await request(app)
    .put(`/api/users/${owner.user.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .send({ name: 'Updated Route Owner' })
  expect(updatedUser.status).toBe(200)
  const connectedUser = await request(app)
    .put(`/api/stripe_auth/${owner.user.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .send({ stripe: 'route-oauth-code' })
  expect(connectedUser.status).toBe(200)
  const ownerDelete = await request(app)
    .delete(`/api/users/${owner.user.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
  expect(ownerDelete.status).toBe(409)
  expect(await User.findById(owner.user.id)).not.toBeNull()
})

test('profile response excludes Stripe secrets and exposes only connection status', async () => {
  const { user, token } = await createUser({ email: 'profile-secrets@example.com' })
  user.stripe_seller = { stripe_user_id: 'acct_private' }
  user.stripe_customer = 'cus_private'
  user.updated = new Date()
  await user.save()

  const response = await request(app)
    .get(`/api/users/${user.id}`)
    .set('Authorization', `Bearer ${token}`)

  expect(response.status).toBe(200)
  expect(response.body.stripe_connected).toBe(true)
  expect(response.body).not.toHaveProperty('stripe_seller')
  expect(response.body).not.toHaveProperty('stripe_customer')
  expect(response.body).not.toHaveProperty('hashed_password')
  expect(response.body).not.toHaveProperty('salt')
  expect(Object.keys(response.body).sort()).toEqual([
    '_id', 'created', 'email', 'name', 'seller', 'stripe_connected', 'updated'
  ].sort())
})

test('user list requires sign-in instead of the original public listing and returns public fields', async () => {
  await createUser({ email: 'listed-user@example.com' })

  const anonymousResponse = await request(app).get('/api/users')
  expect(anonymousResponse.status).toBe(401)

  const { token } = await createUser({ email: 'list-viewer@example.com' })
  const response = await request(app)
    .get('/api/users')
    .set('Authorization', `Bearer ${token}`)

  expect(response.status).toBe(200)
  expect(response.body[0]).toHaveProperty('_id')
  expect(response.body[0]).toHaveProperty('name')
  expect(response.body[0]).toHaveProperty('created')
  expect(Object.keys(response.body[0]).sort()).toEqual(['_id', 'created', 'name'])
})

test('user create and update reject privileged fields accepted by the original mass assignment', async () => {
  const signup = await request(app)
    .post('/api/users')
    .send({
      name: 'Mass Assignment User',
      email: 'mass-assignment-user@example.com',
      password: 'password123',
      seller: true,
      stripe_customer: 'cus_attacker',
      stripe_seller: { stripe_user_id: 'acct_attacker' }
    })
  expect(signup.status).toBe(200)
  const created = await User.findOne({ email: 'mass-assignment-user@example.com' })
  expect(created.stripe_customer).toBeUndefined()
  expect(created.stripe_seller).toBeUndefined()

  const { user, token } = await createUser({ email: 'mass-update-user@example.com' })
  user.stripe_customer = 'cus_real'
  user.stripe_seller = { stripe_user_id: 'acct_real' }
  await user.save()
  const oldPasswordHash = user.hashed_password
  const oldSalt = user.salt

  const update = await request(app)
    .put(`/api/users/${user.id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: 'Updated Name',
      stripe_customer: 'cus_attacker',
      stripe_seller: { stripe_user_id: 'acct_attacker' },
      hashed_password: 'attacker-hash',
      salt: 'attacker-salt'
    })
  expect(update.status).toBe(200)

  const updated = await User.findById(user.id)
  expect(updated.name).toBe('Updated Name')
  expect(updated.stripe_customer).toBe('cus_real')
  expect(updated.stripe_seller.stripe_user_id).toBe('acct_real')
  expect(updated.hashed_password).toBe(oldPasswordHash)
  expect(updated.salt).toBe(oldSalt)

  const stripeAuth = await request(app)
    .put(`/api/stripe_auth/${user.id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({
      stripe: 'oauth-code',
      stripe_seller: { stripe_user_id: 'acct_attacker' }
    })
  expect(stripeAuth.status).toBe(200)
  expect(paymentGateway.exchangeOAuthCode).toHaveBeenCalledWith('oauth-code')
  expect((await User.findById(user.id)).stripe_seller.stripe_user_id).toBe('acct_test')
})

test('product search escapes raw regex input and caps the original unbounded search string', async () => {
  const owner = await createUser({ email: 'search-owner@example.com' })
  const shop = await Shop.create({ name: 'Search Shop', owner: owner.user._id })
  await Product.create([
    { name: 'Literal .* product', quantity: 1, price: 1, shop: shop._id },
    { name: 'Literal ( product', quantity: 1, price: 1, shop: shop._id },
    { name: 'Ordinary product', quantity: 1, price: 1, shop: shop._id },
    { name: 'a'.repeat(100), quantity: 1, price: 1, shop: shop._id }
  ])

  const wildcard = await request(app).get('/api/products').query({ search: '.*' })
  expect(wildcard.status).toBe(200)
  expect(wildcard.body.map((item) => item.name)).toEqual(['Literal .* product'])

  const parenthesis = await request(app).get('/api/products').query({ search: '(' })
  expect(parenthesis.status).toBe(200)
  expect(parenthesis.body.map((item) => item.name)).toEqual(['Literal ( product'])

  const longQuery = await request(app)
    .get('/api/products')
    .query({ search: 'a'.repeat(101) })
  expect(longQuery.status).toBe(200)
  expect(longQuery.body.map((item) => item.name)).toEqual(['a'.repeat(100)])
})

test('product and auction numeric validation rejects values accepted by the original schemas', async () => {
  const owner = await createUser({ email: 'typed-owner@example.com' })
  const shop = await Shop.create({ name: 'Typed Shop', owner: owner.user._id })
  const productValues = {
    name: 'Invalid Numeric Product',
    shop: shop._id,
    price: 4
  }

  await expect(Product.create({ ...productValues, quantity: -1 }))
    .rejects.toMatchObject({ name: 'ValidationError' })
  await expect(Product.create({ ...productValues, quantity: 1.5 }))
    .rejects.toMatchObject({ name: 'ValidationError' })
  await expect(Product.create({ ...productValues, quantity: 1, price: -0.01 }))
    .rejects.toMatchObject({ name: 'ValidationError' })
  await expect(Auction.create({
    itemName: 'Invalid Starting Bid',
    bidEnd: new Date(Date.now() + 60_000),
    seller: owner.user._id,
    startingBid: -1
  })).rejects.toMatchObject({ name: 'ValidationError' })
})

test('product images preserve the original JSON bytes and photo route while stored outside MongoDB', async () => {
  const previousStorageDir = process.env.IMAGE_STORAGE_DIR
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketplace-images-'))
  process.env.IMAGE_STORAGE_DIR = storageDir

  try {
    const owner = await createUser({ email: 'image-storage-owner@example.com' })
    const shop = await Shop.create({ name: 'Image Storage Shop', owner: owner.user._id })
    const product = await Product.create({
      name: 'Stored Image Product',
      quantity: 1,
      price: 2,
      shop: shop._id
    })
    const sourcePath = path.join(storageDir, 'upload.png')
    const imageBytes = Buffer.from('image bytes outside MongoDB')
    fs.writeFileSync(sourcePath, imageBytes)

    await attachImage(product, {
      image: { path: sourcePath, type: 'image/png' }
    })
    await product.save()

    expect(product.image.storageKey).toMatch(new RegExp(`^products/${product.id}/`))
    expect(product.image.data).toBeUndefined()
    const listing = await request(app).get('/api/products/latest')
    expect(listing.body[0].image.contentType).toBe('image/png')
    expect(listing.body[0].image.data).toEqual({
      type: 'Buffer',
      data: Array.from(imageBytes)
    })
    expect(listing.body[0].image).not.toHaveProperty('storageKey')
    const response = await request(app).get(`/api/product/image/${product.id}`)
    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toMatch(/image\/png/)
    expect(response.body).toEqual(imageBytes)
  } finally {
    if (previousStorageDir === undefined) {
      delete process.env.IMAGE_STORAGE_DIR
    } else {
      process.env.IMAGE_STORAGE_DIR = previousStorageDir
    }
    fs.rmSync(storageDir, { recursive: true, force: true })
  }
})

test('image uploads remain bounded by MongoDB document size', async () => {
  const owner = await createUser({ email: 'image-size-owner@example.com' })
  const shop = await Shop.create({ name: 'Image Size Shop', owner: owner.user._id })
  const oversizedImage = Buffer.alloc(16 * 1024 * 1024)

  const response = await request(app)
    .post(`/api/products/by/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('name', 'Oversized Image')
    .field('quantity', '1')
    .field('price', '1')
    .attach('image', oversizedImage, {
      filename: 'oversized.png',
      contentType: 'image/png'
    })

  expect(response.status).toBe(400)
  expect(response.body).toEqual({ message: 'Image could not be uploaded' })
})

test('shop, product and auction updates reject privileged fields accepted by original mass assignment', async () => {
  const owner = await createUser({ email: 'mass-update-owner@example.com' })
  const attacker = await createUser({ email: 'mass-update-attacker@example.com' })
  const shop = await Shop.create({ name: 'Protected Shop', owner: owner.user._id })
  const otherShop = await Shop.create({ name: 'Other Shop', owner: attacker.user._id })
  const product = await Product.create({
    name: 'Protected Product',
    quantity: 2,
    price: 10,
    shop: shop._id
  })
  const auction = await Auction.create({
    itemName: 'Protected Auction',
    bidEnd: new Date(Date.now() + 60_000),
    seller: owner.user._id
  })

  const shopUpdate = await request(app)
    .put(`/api/shops/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('name', 'Updated Shop')
    .field('owner', attacker.user.id)
  expect(shopUpdate.status).toBe(200)
  expect(String((await Shop.findById(shop.id)).owner)).toBe(owner.user.id)

  const productUpdate = await request(app)
    .put(`/api/product/${shop.id}/${product.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('name', 'Updated Product')
    .field('shop', otherShop.id)
  expect(productUpdate.status).toBe(200)

  const auctionUpdate = await request(app)
    .put(`/api/auctions/${auction.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
    .field('itemName', 'Updated Auction')
    .field('seller', attacker.user.id)
    .field('bids', JSON.stringify([{ bidder: attacker.user.id, bid: 999 }]))
  expect(auctionUpdate.status).toBe(200)

  expect(String((await Shop.findById(shop.id)).owner)).toBe(owner.user.id)
  expect(String((await Product.findById(product.id)).shop)).toBe(shop.id)
  const updatedAuction = await Auction.findById(auction.id)
  expect(String(updatedAuction.seller)).toBe(owner.user.id)
  expect(updatedAuction.bids).toHaveLength(0)
})

test('auction bid fields cannot be edited after bids exist', async () => {
  const seller = await createUser({ email: 'auction-edit-seller@example.com' })
  const bidder = await createUser({ email: 'auction-edit-bidder@example.com' })
  const auction = await Auction.create({
    itemName: 'Locked Auction',
    startingBid: 5,
    bidStart: new Date(Date.now() - 1000),
    bidEnd: new Date(Date.now() + 60_000),
    seller: seller.user._id
  })
  await Bid.create({
    auction: auction._id,
    bidder: bidder.user._id,
    bid: 10,
    time: new Date(),
    status: 'accepted'
  })
  auction.bids = []
  await auction.save()

  const response = await request(app)
    .put(`/api/auctions/${auction.id}`)
    .set('Authorization', `Bearer ${seller.token}`)
    .field('startingBid', '50')
    .field('bidEnd', new Date(Date.now() + 120_000).toISOString())

  expect(response.status).toBe(409)
  const unchanged = await Auction.findById(auction.id)
  expect(unchanged.startingBid).toBe(5)
})

test('user, shop and product deletion reject dependent records silently removed by the original handlers', async () => {
  const owner = await createUser({ email: 'dependent-owner@example.com' })
  const shop = await Shop.create({ name: 'Dependent Shop', owner: owner.user._id })
  const product = await Product.create({
    name: 'Dependent Product',
    quantity: 2,
    price: 8,
    shop: shop._id
  })
  const auction = await Auction.create({
    itemName: 'Dependent Auction',
    bidEnd: new Date(Date.now() + 60_000),
    seller: owner.user._id
  })
  await Order.create({
    products: [{
      product: product._id,
      productName: product.name,
      unitPrice: product.price,
      quantity: 1,
      shop: shop._id
    }],
    customer_name: 'Dependent Buyer',
    customer_email: owner.user.email,
    delivery_address: {
      street: '1 Test St',
      city: 'Testville',
      zipcode: '12345',
      country: 'US'
    },
    payment_id: 'cus_dependent',
    user: owner.user._id
  })

  const productDelete = await request(app)
    .delete(`/api/product/${shop.id}/${product.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
  const shopDelete = await request(app)
    .delete(`/api/shops/${shop.id}`)
    .set('Authorization', `Bearer ${owner.token}`)
  const userDelete = await request(app)
    .delete(`/api/users/${owner.user.id}`)
    .set('Authorization', `Bearer ${owner.token}`)

  expect(productDelete.status).toBe(409)
  expect(shopDelete.status).toBe(409)
  expect(userDelete.status).toBe(409)
  expect(await Product.findById(product.id)).not.toBeNull()
  expect(await Shop.findById(shop.id)).not.toBeNull()
  expect(await User.findById(owner.user.id)).not.toBeNull()
  expect(await Auction.findById(auction.id)).not.toBeNull()
})

test('auction deletion rejects linked orders that the original handler would have orphaned', async () => {
  const seller = await createUser({ email: 'auction-delete-owner@example.com' })
  const winner = await createUser({ email: 'auction-delete-winner@example.com' })
  const auction = await Auction.create({
    itemName: 'Auction with linked order',
    bidEnd: new Date(Date.now() - 1000),
    seller: seller.user._id
  })
  await Order.create({
    customer_name: winner.user.name,
    customer_email: winner.user.email,
    user: winner.user._id,
    auction: auction._id
  })

  const response = await request(app)
    .delete(`/api/auctions/${auction.id}`)
    .set('Authorization', `Bearer ${seller.token}`)

  expect(response.status).toBe(409)
  expect(await Auction.findById(auction.id)).not.toBeNull()
})

test('opt-in auction settlement creates an unpaid order absent from the original close behavior', async () => {
  const seller = await createUser({ email: 'auction-order-seller@example.com' })
  const winner = await createUser({ email: 'auction-order-winner@example.com' })
  const auction = await Auction.create({
    itemName: 'Auction Order Item',
    bidEnd: new Date(Date.now() - 1000),
    seller: seller.user._id,
    highestBid: 42,
    highestBidder: winner.user._id,
    settlementStatus: 'pending'
  })
  const bid = await Bid.create({
    auction: auction._id,
    bidder: winner.user._id,
    bid: 42,
    time: new Date(Date.now() - 2000),
    status: 'accepted'
  })
  auction.bids = [bid._id]
  await auction.save()

  const concurrentResults = await Promise.all([
    auctionService.settleExpiredAuctions(),
    auctionService.settleExpiredAuctions()
  ])
  expect(concurrentResults.reduce((total, count) => total + count, 0)).toBe(1)
  await expect(auctionService.settleExpiredAuctions()).resolves.toBe(0)

  const settledAuction = await Auction.findById(auction._id)
  const createdOrders = await Order.find({ auction: auction._id })
  expect(settledAuction.settlementStatus).toBe('settled')
  expect(String(settledAuction.winningOrder)).toBe(String(createdOrders[0]._id))
  expect(createdOrders).toHaveLength(1)
  expect(String(createdOrders[0].user)).toBe(winner.user.id)
  expect(createdOrders[0].customer_name).toBe(winner.user.name)
  expect(createdOrders[0].customer_email).toBe(winner.user.email)
  expect(createdOrders[0].products[0].productName).toBe('Auction Order Item')
  expect(createdOrders[0].products[0].unitPrice).toBe(42)
  expect(createdOrders[0].products[0].quantity).toBe(1)
  expect(createdOrders[0].auction).toEqual(auction._id)
  expect(createdOrders[0].delivery_address).toBeUndefined()
  expect(createdOrders[0].payment_id).toBeUndefined()
})

test('auction settlement claims are atomic across concurrent workers', async () => {
  const seller = await createUser({ email: 'auction-claim-seller@example.com' })
  const now = new Date()
  const auction = await Auction.create({
    itemName: 'Concurrent Claim Item',
    bidEnd: new Date(now.getTime() - 1000),
    seller: seller.user._id,
    settlementStatus: 'pending'
  })
  const staleBefore = new Date(now.getTime() - 5 * 60 * 1000)

  const claims = await Promise.all([
    auctionRepository.claimExpired(now, staleBefore),
    auctionRepository.claimExpired(now, staleBefore)
  ])

  expect(claims.filter(Boolean)).toHaveLength(1)
  expect((await Auction.findById(auction._id)).settlementStatus).toBe('processing')
})

test('auction settlement recovers claims that exceed the lease timeout', async () => {
  const seller = await createUser({ email: 'auction-stale-seller@example.com' })
  const winner = await createUser({ email: 'auction-stale-winner@example.com' })
  const auction = await Auction.create({
    itemName: 'Stale Claim Item',
    bidEnd: new Date(Date.now() - 60_000),
    seller: seller.user._id,
    highestBid: 17,
    highestBidder: winner.user._id,
    settlementStatus: 'processing',
    settlementClaimedAt: new Date(Date.now() - 6 * 60 * 1000)
  })

  await expect(auctionService.settleExpiredAuctions()).resolves.toBe(1)
  expect((await Auction.findById(auction._id)).settlementStatus).toBe('settled')
  expect(await Order.countDocuments({ auction: auction._id })).toBe(1)
})

test('ordinary orders still require a delivery address', async () => {
  const order = new Order({
    products: [{
      productName: 'Catalog Item',
      unitPrice: 10,
      quantity: 1
    }],
    customer_name: 'Address Required',
    customer_email: 'address-required@example.com'
  })

  await expect(order.validate()).rejects.toHaveProperty(
    'errors.delivery_address'
  )
})

test('expired auctions without bids close without creating orders', async () => {
  const seller = await createUser({ email: 'auction-no-winner@example.com' })
  const auction = await Auction.create({
    itemName: 'No Winner Item',
    bidEnd: new Date(Date.now() - 1000),
    seller: seller.user._id
  })

  await expect(auctionService.settleExpiredAuctions()).resolves.toBe(1)

  const closedAuction = await Auction.findById(auction._id)
  expect(closedAuction.settlementStatus).toBe('no_winner')
  expect(await Order.countDocuments({ auction: auction._id })).toBe(0)
})

test('concurrent bids cannot overwrite an existing winning bid', async () => {
  const seller = await createUser({ email: 'atomic-bid-seller@example.com' })
  const firstBidder = await createUser({ email: 'atomic-bid-one@example.com' })
  const secondBidder = await createUser({ email: 'atomic-bid-two@example.com' })
  const auction = await Auction.create({
    itemName: 'Atomic Bid',
    startingBid: 5,
    bidStart: new Date(Date.now() - 1000),
    bidEnd: new Date(Date.now() + 60_000),
    seller: seller.user._id
  })

  const results = await Promise.all([
    auctionService.placeBid(auction.id, 30, firstBidder.user.id),
    auctionService.placeBid(auction.id, 30, secondBidder.user.id)
  ])
  const successful = results.filter(Boolean)

  expect(successful).toHaveLength(1)
  expect(successful[0].highestBid).toBe(30)
  expect(successful[0].bids).toHaveLength(1)
  expect(await Bid.countDocuments({ auction: auction._id, status: 'accepted' })).toBe(1)
})

test('pending bids are reconciled against auction references', async () => {
  const seller = await createUser({ email: 'bid-reconcile-seller@example.com' })
  const bidder = await createUser({ email: 'bid-reconcile-user@example.com' })
  const auction = await Auction.create({
    itemName: 'Bid Reconciliation',
    bidEnd: new Date(Date.now() + 60_000),
    seller: seller.user._id
  })
  const acceptedBid = await Bid.create({
    auction: auction._id,
    bidder: bidder.user._id,
    bid: 5,
    time: new Date(Date.now() - 10 * 60 * 1000),
    status: 'pending'
  })
  const orphanedBid = await Bid.create({
    auction: auction._id,
    bidder: bidder.user._id,
    bid: 6,
    time: new Date(Date.now() - 10 * 60 * 1000),
    status: 'pending'
  })
  const recentPendingBid = await Bid.create({
    auction: auction._id,
    bidder: bidder.user._id,
    bid: 7,
    time: new Date(),
    status: 'pending'
  })
  auction.bids = [acceptedBid._id]
  await auction.save()

  await expect(auctionService.reconcilePendingBids()).resolves.toBe(2)

  expect((await Bid.findById(acceptedBid._id)).status).toBe('accepted')
  expect(await Bid.findById(orphanedBid._id)).toBeNull()
  expect((await Bid.findById(recentPendingBid._id)).status).toBe('pending')
})

test('one invalid winner does not block settlement of later auctions', async () => {
  const seller = await createUser({ email: 'auction-isolation-seller@example.com' })
  const winner = await createUser({ email: 'auction-isolation-winner@example.com' })
  const invalidWinnerId = new mongoose.Types.ObjectId()
  await User.collection.insertOne({
    _id: invalidWinnerId,
    name: 'Winner without email'
  })
  const failedAuction = await Auction.create({
    itemName: 'Auction with invalid winner',
    bidEnd: new Date(Date.now() - 1000),
    seller: seller.user._id,
    highestBid: 12,
    highestBidder: invalidWinnerId,
    settlementStatus: 'pending'
  })
  const validAuction = await Auction.create({
    itemName: 'Auction with valid winner',
    bidEnd: new Date(Date.now() - 1000),
    seller: seller.user._id,
    highestBid: 15,
    highestBidder: winner.user._id,
    settlementStatus: 'pending'
  })
  const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {})

  try {
    await expect(auctionService.settleExpiredAuctions()).resolves.toBe(1)
  } finally {
    errorLog.mockRestore()
  }

  expect((await Auction.findById(failedAuction._id)).settlementStatus).toBe('pending')
  expect((await Auction.findById(validAuction._id)).settlementStatus).toBe('settled')
  expect(await Order.countDocuments({ auction: validAuction._id })).toBe(1)
})

test('auction maintenance runs reconciliation and settlement on startup', async () => {
  const reconcile = jest.spyOn(auctionService, 'reconcilePendingBids')
    .mockResolvedValue(0)
  const settle = jest.spyOn(auctionService, 'settleExpiredAuctions')
    .mockResolvedValue(0)
  const previousEnabled = process.env.AUCTION_SETTLEMENT_ENABLED
  process.env.AUCTION_SETTLEMENT_ENABLED = 'true'
  const timer = startAuctionMaintenance()

  try {
    await new Promise((resolve) => setImmediate(resolve))
    expect(reconcile).toHaveBeenCalledTimes(1)
    expect(settle).toHaveBeenCalledTimes(1)
  } finally {
    clearInterval(timer)
    if (previousEnabled === undefined) {
      delete process.env.AUCTION_SETTLEMENT_ENABLED
    } else {
      process.env.AUCTION_SETTLEMENT_ENABLED = previousEnabled
    }
    reconcile.mockRestore()
    settle.mockRestore()
  }
})

test('socket bid is broadcast to both clients in an auction room', async () => {
  const seller = await createUser({ email: 'auction-seller@example.com' })
  const bidder = await createUser({ email: 'auction-bidder@example.com' })
  const auction = await Auction.create({
    itemName: 'Test Auction',
    bidEnd: new Date(Date.now() + 60_000),
    bidStart: new Date(Date.now() - 60_000),
    startingBid: 10,
    seller: seller.user._id
  })

  const server = http.createServer(app)
  bidding(server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const url = `http://127.0.0.1:${address.port}`
  const firstClient = socketClient(url, {
    query: { token: bidder.token },
    transports: ['websocket']
  })
  const secondClient = socketClient(url, {
    query: { token: bidder.token },
    transports: ['websocket']
  })

  try {
    await Promise.all([
      new Promise((resolve, reject) => {
        firstClient.once('connect', resolve)
        firstClient.once('connect_error', reject)
      }),
      new Promise((resolve, reject) => {
        secondClient.once('connect', resolve)
        secondClient.once('connect_error', reject)
      })
    ])

    firstClient.emit('join auction room', { room: auction.id })
    secondClient.emit('join auction room', { room: auction.id })
    await new Promise((resolve) => setTimeout(resolve, 100))

    const firstBid = new Promise((resolve) => firstClient.once('new bid', resolve))
    const secondBid = new Promise((resolve) => secondClient.once('new bid', resolve))
    firstClient.emit('new bid', {
      room: auction.id,
      bidInfo: { bid: 25 }
    })

    const [firstResult, secondResult] = await Promise.all([firstBid, secondBid])
    expect(String(firstResult._id)).toBe(auction.id)
    expect(String(secondResult._id)).toBe(auction.id)
    expect(firstResult).not.toHaveProperty('highestBid')
    expect(firstResult).not.toHaveProperty('settlementStatus')
    expect(String(firstResult.bids[0].bidder._id)).toBe(bidder.user.id)
    expect(firstResult.bids[0].bid).toBe(25)
    expect(firstResult.bids[0].bidder.name).toBe(bidder.user.name)
    expect(firstResult.bids[0].time).toBeTruthy()

    const higherBidFirst = new Promise((resolve) => firstClient.once('new bid', resolve))
    const higherBidSecond = new Promise((resolve) => secondClient.once('new bid', resolve))
    secondClient.emit('new bid', {
      room: auction.id,
      bidInfo: { bid: 30 }
    })
    const [higherResult, higherResultCopy] = await Promise.all([
      higherBidFirst,
      higherBidSecond
    ])
    expect(higherResult.bids.map((item) => item.bid)).toEqual([30, 25])
    expect(higherResult.bids[0].bidder.name).toBe(bidder.user.name)
    expect(higherResultCopy.bids.map((item) => item.bid)).toEqual([30, 25])

    const storedAuction = await Auction.findById(auction.id)
    expect(storedAuction.bids).toHaveLength(2)
    const storedBid = await Bid.findById(storedAuction.bids[0])
    expect(String(storedBid.auction)).toBe(auction.id)
    expect(String(storedBid.bidder)).toBe(bidder.user.id)
    expect(storedBid.bid).toBe(30)
    expect(storedBid.status).toBe('accepted')
  } finally {
    firstClient.disconnect()
    secondClient.disconnect()
    await new Promise((resolve) => server.close(resolve))
  }
})

test('socket server requires JWT where original bidding accepted unauthenticated connections', async () => {
  const server = http.createServer(app)
  bidding(server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const unauthenticated = socketClient(`http://127.0.0.1:${server.address().port}`, {
    transports: ['websocket'],
    reconnection: false
  })

  try {
    const outcome = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Expected socket rejection')), 1000)
      for (const event of ['connect_error', 'error', 'connect_failed']) {
        unauthenticated.once(event, (error) => {
          clearTimeout(timer)
          resolve({ event, error })
        })
      }
      unauthenticated.once('connect', () => {
        clearTimeout(timer)
        resolve({ event: 'connect' })
      })
    })
    expect(outcome.event).not.toBe('connect')
    expect(['connect_error', 'error', 'connect_failed']).toContain(outcome.event)
    expect(unauthenticated.connected).toBe(false)
  } finally {
    unauthenticated.disconnect()
    await new Promise((resolve) => server.close(resolve))
  }
})

test('socket rejects invalid bids beyond the original current-high-only rule', async () => {
  const seller = await createUser({ email: 'auction-invalid-seller@example.com' })
  const bidder = await createUser({ email: 'auction-invalid-bidder@example.com' })
  const openAuction = {
    itemName: 'Open Auction',
    bidStart: new Date(Date.now() - 60_000),
    bidEnd: new Date(Date.now() + 60_000),
    startingBid: 20,
    seller: seller.user._id
  }
  const auctions = await Auction.create([
    { ...openAuction, itemName: 'Below Starting Bid' },
    {
      ...openAuction,
      itemName: 'Closed Auction',
      bidEnd: new Date(Date.now() - 1_000)
    },
    { ...openAuction, itemName: 'Seller Bid' }
  ])
  const server = http.createServer(app)
  bidding(server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}`
  const bidderSocket = socketClient(url, {
    query: { token: bidder.token },
    transports: ['websocket']
  })
  const sellerSocket = socketClient(url, {
    query: { token: seller.token },
    transports: ['websocket']
  })
  const observerSocket = socketClient(url, {
    query: { token: bidder.token },
    transports: ['websocket']
  })

  try {
    await Promise.all([bidderSocket, sellerSocket, observerSocket].map((socket) =>
      new Promise((resolve, reject) => {
        socket.once('connect', resolve)
        socket.once('connect_error', reject)
      })
    ))
    for (const auction of auctions) {
      bidderSocket.emit('join auction room', { room: auction.id })
      sellerSocket.emit('join auction room', { room: auction.id })
      observerSocket.emit('join auction room', { room: auction.id })
    }
    await new Promise((resolve) => setTimeout(resolve, 100))

    const broadcasts = []
    observerSocket.on('new bid', (result) => broadcasts.push(String(result._id)))
    const attempts = [
      [bidderSocket, auctions[0], 10],
      [bidderSocket, auctions[1], 25],
      [sellerSocket, auctions[2], 25]
    ]

    for (const [socket, auction, amount] of attempts) {
      const rejection = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Expected bid rejection')), 1000)
        socket.once('bid rejected', (result) => {
          clearTimeout(timer)
          resolve(result)
        })
      })
      socket.emit('new bid', {
        room: auction.id,
        bidInfo: { bid: amount }
      })
      const rejected = await rejection
      expect(rejected.reason).toBeTruthy()
      await new Promise((resolve) => setTimeout(resolve, 50))
    }

    expect(await Bid.countDocuments({ status: 'pending' })).toBe(0)
    expect(broadcasts).toEqual([])
  } finally {
    bidderSocket.disconnect()
    sellerSocket.disconnect()
    observerSocket.disconnect()
    await new Promise((resolve) => server.close(resolve))
  }
})
