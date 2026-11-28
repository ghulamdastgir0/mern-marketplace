const API_BASE_URL = '/api'
let unauthorizedSignoutInProgress = false

const handleUnauthorized = (response) => {
  if (
    response.status === 401 &&
    typeof window !== 'undefined' &&
    !unauthorizedSignoutInProgress
  ) {
    unauthorizedSignoutInProgress = true
    window.sessionStorage.removeItem('jwt')
    apiFetch('/auth/signout/', {
      useApiBase: false,
      includeAuth: false,
      handleUnauthorizedResponse: false,
      method: 'GET'
    }).then(() => {
      document.cookie = "t=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;"
      if (window.location.pathname !== '/signin')
        window.location.assign('/signin')
      else
        unauthorizedSignoutInProgress = false
    }).catch((error) => console.log(error))
  }
  return response
}

const apiFetch = async (path, options = {}) => {
  const {
    useApiBase = true,
    includeAuth = true,
    handleUnauthorizedResponse = true,
    ...fetchOptions
  } = options
  const credentials = includeAuth ? auth.isAuthenticated() : false
  const headers = Object.assign({}, fetchOptions.headers)
  if (credentials && credentials.token && !headers.Authorization) {
    headers.Authorization = `Bearer ${credentials.token}`
  }
  const endpoint = useApiBase
    ? `${API_BASE_URL}/${path.replace(/^\/+/, '')}`
    : path
  const response = await fetch(endpoint, { ...fetchOptions, headers })
  if (handleUnauthorizedResponse) handleUnauthorized(response)
  return response.json()
}

const auth = {
  isAuthenticated() {
    if (typeof window === 'undefined')
      return false

    const storedCredentials = window.sessionStorage.getItem('jwt')
    return storedCredentials ? JSON.parse(storedCredentials) : false
  },
  authenticate(jwt, cb) {
    if (typeof window !== "undefined")
      window.sessionStorage.setItem('jwt', JSON.stringify(jwt))
    cb()
  },
  clearJWT(cb) {
    if (typeof window !== "undefined")
      window.sessionStorage.removeItem('jwt')
    cb()
    apiFetch('/auth/signout/', {
      useApiBase: false,
      includeAuth: false,
      handleUnauthorizedResponse: false,
      method: 'GET'
    }).then(() => {
      document.cookie = "t=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;"
    }).catch((error) => console.log(error))
  },
  updateUser(user, cb) {
    if (typeof window !== 'undefined') {
      const storedCredentials = window.sessionStorage.getItem('jwt')
      if (storedCredentials) {
        const credentials = JSON.parse(storedCredentials)
        credentials.user = user
        window.sessionStorage.setItem('jwt', JSON.stringify(credentials))
        cb()
      }
    }
  }
}

export { apiFetch, handleUnauthorized }
export default auth
