const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (err.name === 'UnauthorizedError') {
    return res.status(401).json({
      error: err.name + ': ' + err.message
    })
  }
  if (err) {
    return res.status(err.status || 400).json({
      error: err.message || err.name || 'Request failed'
    })
  }
  return next()
}

export default errorHandler
