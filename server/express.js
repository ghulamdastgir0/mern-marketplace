import express from 'express'
import path from 'path'
import bodyParser from 'body-parser'
import cookieParser from 'cookie-parser'
import compress from 'compression'
import cors from 'cors'
import helmet from 'helmet'
import Template from './../template'
import userRoutes from './routes/user.routes'
import authRoutes from './routes/auth.routes'
import shopRoutes from './routes/shop.routes'
import productRoutes from './routes/product.routes'
import orderRoutes from './routes/order.routes'
import auctionRoutes from './routes/auction.routes'

// modules for server side rendering
import React from 'react'
import ReactDOMServer from 'react-dom/server'
import MainRouter from './../client/MainRouter'
import { StaticRouter } from 'react-router-dom'

import { ServerStyleSheets, ThemeProvider } from '@material-ui/styles'
import theme from './../client/theme'
//end

//comment out before building for production
import devBundle from './devBundle'
import serverConfig from './config'
import errorHandler from './middleware/error.middleware'
import createPaymentGateway from './integrations/payment.service'
import { createCorsOptions } from './middleware/cors-options'

const CURRENT_WORKING_DIR = process.cwd()
const createApp = ({
  paymentGateway = createPaymentGateway(),
  routes = {
    userRoutes,
    authRoutes,
    shopRoutes,
    productRoutes,
    orderRoutes,
    auctionRoutes
  }
} = {}) => {
  const app = express()
  app.locals.paymentGateway = paymentGateway

  if (serverConfig.env === 'development') devBundle.compile(app)

  app.use(bodyParser.json())
  app.use(bodyParser.urlencoded({ extended: true }))
  app.use(cookieParser())
  app.use(compress())
  app.use(helmet())
  app.use(cors(createCorsOptions(serverConfig.env, process.env.CORS_ORIGINS)))
  app.use('/dist', express.static(path.join(CURRENT_WORKING_DIR, 'dist')))

  app.use('/', routes.userRoutes)
  app.use('/', routes.authRoutes)
  app.use('/', routes.shopRoutes)
  app.use('/', routes.productRoutes)
  app.use('/', routes.orderRoutes)
  app.use('/', routes.auctionRoutes)

  app.get('*', (req, res) => {
    const sheets = new ServerStyleSheets()
    const context = {}
    const markup = ReactDOMServer.renderToString(
      sheets.collect(
        <StaticRouter location={req.url} context={context}>
            <ThemeProvider theme={theme}>
              <MainRouter/>
            </ThemeProvider>
        </StaticRouter>
      )
    )
    if (context.url) return res.redirect(303, context.url)
    const css = sheets.toString()
    return res.status(200).send(Template({ markup, css }))
  })

  app.use(errorHandler)
  return app
}

export { createApp }
export default createApp
