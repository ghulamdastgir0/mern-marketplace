import jwt from 'jsonwebtoken'
import config from '../config'
import AppError from '../errors/app-error'
import * as userService from './user.service'

const AUTH_TOKEN_LIFETIME_SECONDS = 7 * 24 * 60 * 60

const signIn = async (email, password) => {
  try {
    const user = await userService.findByEmail(email)
    if (!user) throw new AppError(401, 'User not found')
    if (!await userService.authenticate(user, password)) {
      throw new AppError(401, "Email and password don't match.")
    }

    return {
      token: jwt.sign({ _id: user._id }, config.jwtSecret, {
        expiresIn: AUTH_TOKEN_LIFETIME_SECONDS
      }),
      user
    }
  } catch (error) {
    if (
      error instanceof AppError &&
      error.status === 401 &&
      ['User not found', "Email and password don't match."].includes(error.message)
    ) {
      throw error
    }
    throw new AppError(401, 'Could not sign in')
  }
}

export { signIn, AUTH_TOKEN_LIFETIME_SECONDS }
