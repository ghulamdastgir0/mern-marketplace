import formidable from 'formidable'
import fs from 'fs'

const parseMultipart = (req) => new Promise((resolve, reject) => {
  const form = new formidable.IncomingForm()
  form.keepExtensions = true
  form.parse(req, (err, fields, files) => {
    if (err) return reject(err)
    return resolve({ fields, files })
  })
})

const attachImage = (entity, files, imageField = 'image') => {
  if (!files || !files[imageField]) return entity
  entity.image.data = fs.readFileSync(files[imageField].path)
  entity.image.contentType = files[imageField].type
  return entity
}

export { parseMultipart, attachImage }
