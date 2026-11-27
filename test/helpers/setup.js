process.env.NODE_ENV = 'test'
jest.setTimeout(600000)
jest.mock('../../client/auction/Bidding', () => () => null)
