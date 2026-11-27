import { apiFetch } from '../auth/auth-helper'

const create = async (params, credentials, shop) => {
  try {
    return await apiFetch('/shops/by/'+ params.userId, {
      method: 'POST',
      headers: {
        'Accept': 'application/json'
      },
      body: shop
    })
  } catch(err) {
    console.log(err)
  }
}

const list = async (signal) => {
  try {
    return await apiFetch('/shops', {
      method: 'GET',
      signal: signal
    })
  }catch(err) {
    console.log(err)
  }
}

const listByOwner = async (params, credentials, signal) => {
  try {
    return await apiFetch('/shops/by/'+params.userId, {
      method: 'GET',
      signal: signal,
      headers: {
        'Accept': 'application/json'
      }
    })
  }catch(err){
    console.log(err)
  }
}

const read = async (params, signal) => {
  try {
    return await apiFetch('/shop/' + params.shopId, {
      method: 'GET',
      signal: signal,
    })
  }catch(err) {
    console.log(err)
  }
}

const update = async (params, credentials, shop) => {
  try {
    return await apiFetch('/shops/' + params.shopId, {
      method: 'PUT',
      headers: {
        'Accept': 'application/json'
      },
      body: shop
    })
  } catch(err) {
    console.log(err)
  }
}

const remove = async (params, credentials) => {
  try {
    return await apiFetch('/shops/' + params.shopId, {
      method: 'DELETE',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      }
    })
  } catch(err) {
    console.log(err)
  }
}

export {
  create,
  list,
  listByOwner,
  read,
  update,
  remove
}
