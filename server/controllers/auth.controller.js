import User from '../models/user.model'
import jwt from 'jsonwebtoken'
import expressJwt from 'express-jwt'
import config from './../config'
import { hasAuthorization as authorizationGuard } from './../middleware/authorization.middleware'

const signin = async (req, res) => {
  try {
    let user = await User.findOne({
        "email": req.body.email
      })

      if (!user)
        return res.status('401').json({
          error: "User not found"
        })

      if (!user.authenticate(req.body.password)) {
        return res.status('401').send({
          error: "Email and password don't match."
        })
      }

      const token = jwt.sign({
        _id: user._id
      }, config.jwtSecret)

      res.cookie("t", token, {
        expires: new Date(Date.now() + 9999),
        httpOnly: true,
        sameSite: 'lax'
      })

      return res.json({
        token,
        user: {_id: user._id, name: user.name, email: user.email, seller: user.seller}
      })
  } catch (err) {
    return res.status('401').json({
      error: "Could not sign in"
    })
  }
}

const signout = (req, res) => {
  res.clearCookie("t")
  return res.status('200').json({
    message: "signed out"
  })
}

const requireSignin = expressJwt({
  secret: config.jwtSecret,
  userProperty: 'auth'
})

const hasAuthorization = authorizationGuard('profile')

export default {
  signin,
  signout,
  requireSignin,
  hasAuthorization
}
