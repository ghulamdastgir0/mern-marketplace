import jwt from 'jsonwebtoken'
import config from '../../server/config'
import * as userService from '../../server/services/user.service'

const createUser = async (overrides = {}) => {
  const user = await userService.create({
    name: overrides.name || 'Test Seller',
    email: overrides.email || `seller-${Date.now()}-${Math.random()}@example.com`,
    password: overrides.password || 'password123',
    seller: overrides.seller === undefined ? true : overrides.seller
  })
  const token = jwt.sign({ _id: user._id }, config.jwtSecret)
  return { user, token }
}

export default createUser
