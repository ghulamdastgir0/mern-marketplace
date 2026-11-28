const assert = require('assert')
const fs = require('fs')
const path = require('path')
const test = require('node:test')

const root = path.resolve(__dirname, '..')
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8')

test('browser config omits secrets that were present in the original shared config', () => {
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

test('every route parameter has a registered loader', () => {
  const routeFiles = [
    'server/routes/auction.routes.js',
    'server/routes/order.routes.js',
    'server/routes/product.routes.js',
    'server/routes/shop.routes.js',
    'server/routes/user.routes.js'
  ]

  for (const file of routeFiles) {
    const source = read(file)
    const paths = [...source.matchAll(/router\.route\(['"`]([^'"`]+)['"`]\)/g)]
      .map((match) => match[1])
    const routeParams = paths.flatMap((routePath) =>
      [...routePath.matchAll(/:([A-Za-z][A-Za-z0-9_]*)/g)]
        .map((match) => match[1])
    )
    const loaders = new Set(
      [...source.matchAll(/router\.param\(['"`]([^'"`]+)['"`]/g)]
        .map((match) => match[1])
    )

    for (const param of routeParams) {
      assert.ok(loaders.has(param), `${file} uses :${param} without router.param`)
    }
  }
})

test('application services use repositories instead of importing models', () => {
  for (const file of [
    'server/services/auction.service.js',
    'server/services/order.service.js',
    'server/services/product.service.js',
    'server/services/shop.service.js',
    'server/services/user.service.js'
  ]) {
    assert.doesNotMatch(read(file), /from ['"].*\/models\//)
  }
})

test('client API modules delegate request handling to apiFetch', () => {
  for (const file of [
    'client/auction/api-auction.js',
    'client/order/api-order.js',
    'client/product/api-product.js',
    'client/shop/api-shop.js',
    'client/user/api-user.js',
    'client/auth/api-auth.js'
  ]) {
    const source = read(file)
    assert.match(source, /apiFetch/)
    assert.doesNotMatch(source, /\bfetch\s*\(/)
    assert.doesNotMatch(source, /response\.json\s*\(/)
  }
})

test('shop, product, order, and user controllers delegate persistence to services', () => {
  for (const [file, service] of [
    ['server/controllers/shop.controller.js', 'shop.service'],
    ['server/controllers/product.controller.js', 'product.service'],
    ['server/controllers/order.controller.js', 'order.service'],
    ['server/controllers/user.controller.js', 'user.service']
  ]) {
    const source = read(file)
    assert.match(source, new RegExp(service.replace('.', '\\.')))
    assert.doesNotMatch(source, /from ['"].*\/models\//)
  }
})

test('controllers use centralized async errors instead of db error catches', () => {
  for (const file of [
    'server/controllers/auction.controller.js',
    'server/controllers/order.controller.js',
    'server/controllers/product.controller.js',
    'server/controllers/shop.controller.js',
    'server/controllers/user.controller.js'
  ]) {
    const source = read(file)
    assert.doesNotMatch(source, /dbErrorHandler/)
  }
})

test('REST authentication reads only the Authorization Bearer header', () => {
  const source = read('server/controllers/auth.controller.js')
  assert.doesNotMatch(source, /req\.cookies/)
  assert.doesNotMatch(source, /getToken/)
})

test('auction controller has no direct model or persistence operations', () => {
  const source = read('server/controllers/auction.controller.js')
  assert.doesNotMatch(source, /from ['"].*\/models\//)
  assert.doesNotMatch(source, /\bnew Auction\b/)
  assert.doesNotMatch(source, /\.save\s*\(/)
  assert.match(source, /auctionService/)
})

test('settlement migration applies open and expired statuses idempotently', () => {
  const source = read('server/migrations/phase3/prepare-auction-settlement.js')
  assert.match(source, /bidEnd:\s*\{\s*\$gt:\s*migrationStartedAt/)
  assert.match(source, /bidEnd:\s*\{\s*\$lte:\s*migrationStartedAt/)
  assert.match(source, /\$set:\s*\{\s*settlementStatus:\s*'pending'/)
  assert.match(source, /\$set:\s*\{\s*settlementStatus:\s*'settled'/)
  assert.match(source, /settlementStatus:\s*\{\s*\$exists:\s*false/)
})
