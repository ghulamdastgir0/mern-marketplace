import stripe from 'stripe'
import request from 'request'
import serverConfig from '../config'

const createPaymentGateway = (config = serverConfig.stripe) => {
  const client = stripe(config.secretKey)

  const exchangeOAuthCode = (code) => new Promise((resolve, reject) => {
    request({
      url: 'https://connect.stripe.com/oauth/token',
      method: 'POST',
      json: true,
      body: {
        client_secret: config.secretKey,
        code,
        grant_type: 'authorization_code'
      }
    }, (error, response, body) => {
      if (error) return reject(error)
      if (body && body.error) {
        const providerError = new Error(body.error_description)
        providerError.status = 400
        return reject(providerError)
      }
      return resolve(body)
    })
  })

  return {
    exchangeOAuthCode,
    createOrUpdateCustomer: async ({ customerId, email, token }) => {
      if (customerId) {
        return client.customers.update(customerId, { source: token })
      }
      return client.customers.create({ email, source: token })
    },
    createCharge: async ({ amount, customerId, stripeAccountId }) => {
      const token = await client.tokens.create(
        { customer: customerId },
        { stripeAccount: stripeAccountId }
      )
      return client.charges.create(
        {
          amount: amount * 100,
          currency: 'usd',
          source: token.id
        },
        { stripeAccount: stripeAccountId }
      )
    }
  }
}

export default createPaymentGateway
