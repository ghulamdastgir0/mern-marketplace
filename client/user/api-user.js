import { apiFetch } from '../auth/auth-helper'

const create = async (user) => {
  try {
    return await apiFetch('/users/', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(user)
    })
  } catch (err) {
    console.log(err)
  }
}

const list = async (signal) => {
  try {
    return await apiFetch('/users/', { method: 'GET', signal })
  } catch (err) {
    console.log(err)
  }
}

const read = async (params, credentials, signal) => {
  try {
    return await apiFetch('/users/' + params.userId, {
      method: 'GET',
      signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      }
    })
  } catch (err) {
    console.log(err)
  }
}

const update = async (params, credentials, user) => {
  try {
    return await apiFetch('/users/' + params.userId, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(user)
    })
  } catch (err) {
    console.log(err)
  }
}

const remove = async (params, credentials) => {
  try {
    return await apiFetch('/users/' + params.userId, {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      }
    })
  } catch (err) {
    console.log(err)
  }
}

const stripeUpdate = async (params, credentials, auth_code, signal) => {
  try {
    return await apiFetch('/stripe_auth/' + params.userId, {
      method: 'PUT',
      signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ stripe: auth_code })
    })
  } catch (err) {
    console.log(err)
  }
}

export {
  create,
  list,
  read,
  update,
  remove,
  stripeUpdate
}
