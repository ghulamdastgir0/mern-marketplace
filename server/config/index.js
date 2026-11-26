import publicConfig from '../../config/config'

const serverConfig = {
  env: process.env.NODE_ENV || 'development',
  port: process.env.PORT || 3000,
  jwtSecret: process.env.JWT_SECRET || 'YOUR_secret_key',
  mongoUri: process.env.MONGODB_URI ||
    process.env.MONGO_HOST ||
    'mongodb://' + (process.env.IP || 'localhost') + ':' +
    (process.env.MONGO_PORT || '27017') +
    '/mernproject',
  stripe: {
    secretKey: process.env.STRIPE_TEST_SECRET_KEY || 'YOUR_stripe_test_secret_key',
    clientId: process.env.STRIPE_CONNECT_TEST_CLIENT_ID ||
      publicConfig.stripe_connect_test_client_id
  }
}

export default serverConfig
