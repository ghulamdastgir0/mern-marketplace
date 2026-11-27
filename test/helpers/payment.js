const createFakePaymentGateway = () => ({
  exchangeOAuthCode: jest.fn().mockResolvedValue({ stripe_user_id: 'acct_test' }),
  createOrUpdateCustomer: jest.fn().mockResolvedValue({ id: 'cus_test' }),
  createCharge: jest.fn().mockResolvedValue({ id: 'ch_test' })
})

export default createFakePaymentGateway
