import errorHandler from '../../server/middleware/error.middleware'
import asyncHandler from '../../server/middleware/async-handler'
import AppError from '../../server/errors/app-error'

test('central error middleware retains its current status and response shape', () => {
  const error = Object.assign(new Error('Forbidden'), { status: 403 })
  const response = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn()
  }
  const next = jest.fn()

  errorHandler(error, {}, response, next)

  expect(response.status).toHaveBeenCalledWith(403)
  expect(response.json).toHaveBeenCalledWith({ error: 'Forbidden' })
  expect(next).not.toHaveBeenCalled()
})

test('asyncHandler forwards AppError through the central response format', async () => {
  const response = {
    headersSent: false,
    status: jest.fn().mockReturnThis(),
    json: jest.fn()
  }
  const next = jest.fn((error) => {
    errorHandler(error, {}, response, jest.fn())
  })
  const handler = asyncHandler(async () => {
    throw new AppError(409, 'Order conflict')
  })

  await handler({}, response, next)

  expect(response.status).toHaveBeenCalledWith(409)
  expect(response.json).toHaveBeenCalledWith({ error: 'Order conflict' })
})
