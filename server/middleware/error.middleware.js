import AppError from '../errors/app-error'
import dbErrorHandler from '../helpers/dbErrorHandler'

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (err.name === 'UnauthorizedError') {
    return res.status(401).json({
      error: err.name + ': ' + err.message
    })
  }
  if (err) {
    const status = err.status || 400
    if (err.responseBody) return res.status(status).json(err.responseBody)

    let message
    if (err instanceof AppError) {
      message = err.message
    } else if (err.code || err.errors) {
      message = dbErrorHandler.getErrorMessage(err)
    } else {
      message = err.message || err.name || 'Request failed'
    }

    return res.status(status).json({ error: message })
  }
  return next()
}

export default errorHandler
