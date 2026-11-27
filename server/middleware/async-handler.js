const asyncHandler = (handler) => (...args) => {
  const next = args[2]
  return Promise.resolve()
    .then(() => handler(...args))
    .catch(next)
}

export default asyncHandler
