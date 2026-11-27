const createCorsOptions = (environment, configuredOrigins) => {
  const allowedOrigins = (configuredOrigins || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
  const allowAnyOrigin = environment !== 'production' && allowedOrigins.length === 0

  return {
    origin: (origin, callback) => {
      if (allowAnyOrigin) return callback(null, true)
      return callback(null, Boolean(origin && allowedOrigins.includes(origin)))
    }
  }
}

export { createCorsOptions }
