class AppError extends Error {
  constructor(status, message, responseBody) {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.responseBody = responseBody
  }
}

export default AppError
