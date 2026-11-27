import crypto from 'crypto'
import bcrypt from 'bcryptjs'

const setPassword = async (user, password) => {
  user.password = password
  user.hashed_password = await bcrypt.hash(password, 10)
  user.salt = undefined
}

const authenticate = async (user, plainText) => {
  if (typeof user.hashed_password !== 'string') return false
  if (/^\$2[aby]\$/.test(user.hashed_password)) {
    return bcrypt.compare(plainText, user.hashed_password)
  }
  if (!user.salt) return false

  const legacyHash = crypto
    .createHmac('sha1', user.salt)
    .update(plainText)
    .digest('hex')
  if (legacyHash !== user.hashed_password) return false

  user.hashed_password = await bcrypt.hash(plainText, 10)
  user.salt = undefined
  await user.save()
  return true
}

export { setPassword, authenticate }
