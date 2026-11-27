import queryString from 'query-string'
import { apiFetch } from '../auth/auth-helper'
const create = async (params, credentials, product) => {
  try {
    return await apiFetch('/products/by/'+ params.shopId, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: product
    })
  } catch(err) {
    console.log(err)
  }
}

const read = async (params, signal) => {
  try {
    return await apiFetch('/products/' + params.productId, {
      method: 'GET',
      signal
    })
  } catch(err) {
    console.log(err)
  }
}

const update = async (params, credentials, product) => {
  try {
    return await apiFetch('/product/' + params.shopId +'/'+params.productId, {
      method: 'PUT',
      headers: { Accept: 'application/json' },
      body: product
    })
  } catch(err) {
    console.log(err)
  }
}

const remove = async (params, credentials) => {
  try {
    return await apiFetch('/product/' + params.shopId +'/'+params.productId, {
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

const listByShop = async (params, signal) => {
  try {
    return await apiFetch('/products/by/'+params.shopId, {
      method: 'GET',
      signal
    })
  } catch(err) {
    console.log(err)
  }
}

const listLatest = async (signal) => {
  try {
    return await apiFetch('/products/latest', {
      method: 'GET',
      signal
    })
  } catch(err) {
    console.log(err)
  }
}

const listRelated = async (params, signal) => {
  try {
    return await apiFetch('/products/related/'+params.productId, {
      method: 'GET',
      signal
    })
  } catch(err) {
    console.log(err)
  }
}

const listCategories = async (signal) => {
  try {
    return await apiFetch('/products/categories', {
      method: 'GET',
      signal
    })
  } catch(err) {
    console.log(err)
  }
}

const list = async (params, signal) => {
  const query = queryString.stringify(params)
  try {
    return await apiFetch('/products?'+query, {
      method: 'GET',
      signal
    })
  }catch(err) {
    console.log(err)
  }
}

export {
  create,
  read,
  update,
  remove,
  listByShop,
  listLatest,
  listRelated,
  listCategories,
  list
}
