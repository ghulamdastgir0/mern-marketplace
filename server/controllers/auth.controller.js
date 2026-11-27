import expressJwt from 'express-jwt'
import config from './../config'
import { hasAuthorization as authorizationGuard } from './../middleware/authorization.middleware'
import asyncHandler from '../middleware/async-handler'
import { signIn, AUTH_TOKEN_LIFETIME_SECONDS } from '../services/auth.service'

const signin = async (req, res) => {
  const { token, user } = await signIn(req.body.email, req.body.password)
  res.cookie('t', token, {
    maxAge: AUTH_TOKEN_LIFETIME_SECONDS * 1000,
    httpOnly: true,
    sameSite: 'lax',
    secure: config.env === 'production'
  })

  return res.json({
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      seller: user.seller
    }
  })
}

const signout = (req, res) => {
  res.clearCookie('t')
  return res.status(200).json({
    message: 'signed out'
  })
}

const requireSignin = expressJwt({
  secret: config.jwtSecret,
  userProperty: 'auth',
  getToken: (req) => {
    if (req.cookies && req.cookies.t) return req.cookies.t
    const authorization = req.headers.authorization
    if (authorization && authorization.startsWith('Bearer ')) {
      return authorization.slice('Bearer '.length)
    }
    return null
  }
})

const hasAuthorization = authorizationGuard('profile')

export default {
  signin: asyncHandler(signin),
  signout,
  requireSignin,
  hasAuthorization
}
