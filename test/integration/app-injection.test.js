import buildApp from '../helpers/app'

test('createApp receives the configured payment gateway', () => {
  const paymentGateway = {
    exchangeOAuthCode: jest.fn(),
    createOrUpdateCustomer: jest.fn(),
    createCharge: jest.fn()
  }

  const app = buildApp(paymentGateway)

  expect(app.locals.paymentGateway).toBe(paymentGateway)
})
