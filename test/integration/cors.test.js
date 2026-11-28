import { createCorsOptions } from '../../server/middleware/cors-options'

const checkOrigin = (options, origin) => new Promise((resolve, reject) => {
  options.origin(origin, (error, allowed) => {
    if (error) return reject(error)
    resolve(allowed)
  })
})

test('production CORS blocks origins allowed by the original unrestricted cors()', async () => {
  const options = createCorsOptions('production', undefined)

  await expect(checkOrigin(options, undefined)).resolves.toBe(false)
  await expect(checkOrigin(options, 'https://external.example')).resolves.toBe(false)
})

test('CORS allow-list accepts only configured origins', async () => {
  const options = createCorsOptions(
    'production',
    'https://shop.example, https://admin.example'
  )

  await expect(checkOrigin(options, 'https://shop.example')).resolves.toBe(true)
  await expect(checkOrigin(options, 'https://admin.example')).resolves.toBe(true)
  await expect(checkOrigin(options, 'https://attacker.example')).resolves.toBe(false)
})

test('non-production CORS retains permissive behavior when no allow-list is set', async () => {
  const options = createCorsOptions('test', undefined)

  await expect(checkOrigin(options, 'https://local-client.example')).resolves.toBe(true)
})
