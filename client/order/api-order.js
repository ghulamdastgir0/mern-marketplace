import { apiFetch } from '../auth/auth-helper'

const create = async (params, credentials, order, token) => {
  try {
    return await apiFetch('/orders/'+params.userId, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ order, token })
    })
  } catch(err) {
    console.log(err)
  }
}

const listByShop = async (params, credentials, signal) => {
  try {
    return await apiFetch('/orders/shop/'+params.shopId, {
      method: 'GET',
      signal,
      headers: { Accept: 'application/json' }
    })
  }catch(err){
    console.log(err)
  }
}

const update = async (params, credentials, product) => {
  try {
    return await apiFetch('/order/status/' + params.shopId, {
      method: 'PUT',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(product)
    })
  } catch(err){
    console.log(err)
  }
}

const cancelProduct = async (params, credentials, product) => {
  try {
    return await apiFetch(
      '/order/' + params.orderId + '/cancel/' + params.shopId + '/' + params.productId,
      {
      method: 'PUT',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(product)
      }
    )
  }catch(err){
    console.log(err)
  }
}

const processCharge = async (params, credentials, product) => {
  try {
    return await apiFetch('/order/'+params.orderId+'/charge/'+params.userId+'/'+params.shopId, {
      method: 'PUT',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(product)
    })
  } catch(err) {
    console.log(err)
  }
}

const getStatusValues = async (signal) => {
  try {
    return await apiFetch('/order/status_values', {
      method: 'GET',
      signal
    })
  }catch(err) { 
    console.log(err)
  }
}

const listByUser = async (params, credentials, signal) => {
  try {
    return await apiFetch('/orders/user/'+params.userId, {
      method: 'GET',
      signal,
      headers: { Accept: 'application/json' }
    })
  }catch(err) {
    console.log(err)
  }
}

const read = async (params, credentials, signal) => {
  try {
    return await apiFetch('/order/' + params.orderId, {
      method: 'GET',
      signal
    })
  } catch(err) {
    console.log(err)
  }
}

export {
  create,
  listByShop,
  update,
  cancelProduct,
  processCharge,
  getStatusValues,
  listByUser,
  read
}
