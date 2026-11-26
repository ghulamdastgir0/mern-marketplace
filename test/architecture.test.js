const assert = require('assert')
const fs = require('fs')
const path = require('path')
const test = require('node:test')

const root = path.resolve(__dirname, '..')
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8')

test('browser config does not contain server secrets', () => {
  const clientConfig = read('config/config.js')
  assert.doesNotMatch(clientConfig, /jwtSecret|mongoUri|stripe_test_secret_key|process\.env\.JWT/)
})

test('auction socket handler delegates bid persistence to the auction service', () => {
  const socketController = read('server/controllers/bidding.controller.js')
  assert.match(socketController, /auctionService\.placeBid/)
  assert.doesNotMatch(socketController, /Auction\.findOneAndUpdate/)
})

test('shop, product, and auction controllers use the shared image service', () => {
  for (const file of [
    'server/controllers/shop.controller.js',
    'server/controllers/product.controller.js',
    'server/controllers/auction.controller.js'
  ]) {
    const source = read(file)
    assert.match(source, /image\.service/)
    assert.doesNotMatch(source, /new formidable\.IncomingForm/)
  }
})

test('Stripe SDK usage is isolated from the user controller', () => {
  const userController = read('server/controllers/user.controller.js')
  const paymentService = read('server/integrations/payment.service.js')
  assert.doesNotMatch(userController, /from ['"]stripe['"]/)
  assert.doesNotMatch(userController, /myStripe/)
  assert.match(paymentService, /from ['"]stripe['"]/)
})
