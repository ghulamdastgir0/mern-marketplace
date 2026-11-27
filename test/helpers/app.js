import { createApp } from '../../server/express'

const buildApp = (paymentGateway) => createApp({ paymentGateway })

export default buildApp
