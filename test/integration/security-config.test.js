import { apiFetch, handleUnauthorized } from '../../client/auth/auth-helper'

test('production config requires secrets the original startup allowed to be missing', () => {
  const environment = {
    NODE_ENV: process.env.NODE_ENV,
    JWT_SECRET: process.env.JWT_SECRET,
    STRIPE_TEST_SECRET_KEY: process.env.STRIPE_TEST_SECRET_KEY
  }

  try {
    process.env.NODE_ENV = 'production'
    process.env.STRIPE_TEST_SECRET_KEY = 'sk_test_configured'
    delete process.env.JWT_SECRET

    expect(() => jest.isolateModules(() => require('../../server/config')))
      .toThrow(/JWT_SECRET/)

    process.env.JWT_SECRET = 'too-short'
    expect(() => jest.isolateModules(() => require('../../server/config')))
      .toThrow(/JWT_SECRET/)

    process.env.JWT_SECRET = 'a'.repeat(32)
    delete process.env.STRIPE_TEST_SECRET_KEY
    expect(() => jest.isolateModules(() => require('../../server/config')))
      .toThrow(/STRIPE_TEST_SECRET_KEY/)
  } finally {
    Object.keys(environment).forEach((key) => {
      if (environment[key] === undefined) delete process.env[key]
      else process.env[key] = environment[key]
    })
  }
})

test('an authenticated API 401 clears the session instead of leaving the original stale session active', async () => {
  const previousWindow = global.window
  const previousDocument = global.document
  const previousFetch = global.fetch
  const removeItem = jest.fn()
  const assign = jest.fn()
  global.fetch = jest.fn().mockResolvedValue({
    status: 200,
    json: jest.fn().mockResolvedValue({ message: 'signed out' })
  })
  global.window = {
    location: { pathname: '/user/123', assign },
    sessionStorage: { removeItem }
  }
  global.document = { cookie: '' }

  try {
    const response = { status: 401 }
    expect(handleUnauthorized(response)).toBe(response)
    await new Promise((resolve) => setImmediate(resolve))
    expect(removeItem).toHaveBeenCalledWith('jwt')
    expect(global.fetch).toHaveBeenCalledWith('/auth/signout/', {
      method: 'GET',
      headers: {}
    })
    expect(assign).toHaveBeenCalledWith('/signin')
  } finally {
    if (previousWindow === undefined) delete global.window
    else global.window = previousWindow
    if (previousDocument === undefined) delete global.document
    else global.document = previousDocument
    if (previousFetch === undefined) delete global.fetch
    else global.fetch = previousFetch
  }
})

test('apiFetch adds its base path and stored Bearer token and parses JSON', async () => {
  const previousWindow = global.window
  const previousFetch = global.fetch
  const payload = { data: 'ok' }
  global.window = {
    sessionStorage: {
      getItem: jest.fn(() => JSON.stringify({
        token: 'stored-token',
        user: { _id: '123', name: 'Stored User' }
      }))
    }
  }
  global.fetch = jest.fn().mockResolvedValue({
    status: 200,
    json: jest.fn().mockResolvedValue(payload)
  })

  try {
    await expect(apiFetch('/users/123', { method: 'GET' })).resolves.toEqual(payload)
    expect(global.fetch).toHaveBeenCalledWith('/api/users/123', {
      method: 'GET',
      headers: { Authorization: 'Bearer stored-token' }
    })
  } finally {
    if (previousWindow === undefined) delete global.window
    else global.window = previousWindow
    if (previousFetch === undefined) delete global.fetch
    else global.fetch = previousFetch
  }
})
