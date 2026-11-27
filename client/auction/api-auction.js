import { apiFetch } from '../auth/auth-helper'

const create = async (params, credentials, auction) => {
  try {
    return await apiFetch('/auctions/by/'+ params.userId, {
      method: 'POST',
      headers: {
        'Accept': 'application/json'
      },
      body: auction
    })
  } catch(err) {
    console.log(err)
  }
}

const listOpen = async (signal) => {
  try {
    return await apiFetch('/auctions', {
      method: 'GET',
      signal
    })
  }catch(err) {
    console.log(err)
  }
}

const listBySeller = async (params, credentials, signal) => {
  try {
    return await apiFetch('/auctions/by/'+params.userId, {
      method: 'GET',
      signal,
      headers: {
        'Accept': 'application/json'
      }
    })
  }catch(err){
    console.log(err)
  }
}

const listByBidder = async (params, credentials, signal) => {
  try {
    return await apiFetch('/auctions/bid/'+params.userId, {
      method: 'GET',
      signal,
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
    return await apiFetch('/auction/' + params.auctionId, {
      method: 'GET',
      signal
    })
  }catch(err) {
    console.log(err)
  }
}

const update = async (params, credentials, auction) => {
  try {
    return await apiFetch('/auctions/' + params.auctionId, {
      method: 'PUT',
      headers: {
        'Accept': 'application/json'
      },
      body: auction
    })
  } catch(err) {
    console.log(err)
  }
}

const remove = async (params, credentials) => {
  try {
    return await apiFetch('/auctions/' + params.auctionId, {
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
  listOpen,
  listBySeller,
  listByBidder,
  read,
  update,
  remove
}
