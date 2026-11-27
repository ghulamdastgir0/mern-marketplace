import { apiFetch } from './auth-helper'

const signin = async (user) => {
  try {
    return await apiFetch('/auth/signin/', {
      useApiBase: false,
      includeAuth: false,
      handleUnauthorizedResponse: false,
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify(user)
    })
  } catch(err) {
    console.log(err)
  }
}

const signout = async () => {
  try {
    return await apiFetch('/auth/signout/', {
      useApiBase: false,
      includeAuth: false,
      handleUnauthorizedResponse: false,
      method: 'GET'
    })
  } catch(err) {
    console.log(err)
  }
}

export {
  signin,
  signout
}