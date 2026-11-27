import mongoose from 'mongoose'
const OrderLineSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.ObjectId, ref: 'Product' },
  productName: { type: String, required: 'Product name is required' },
  unitPrice: { type: Number, min: 0, required: 'Unit price is required' },
  quantity: {
    type: Number,
    required: 'Quantity is required',
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: 'Quantity must be a whole number'
    }
  },
  shop: { type: mongoose.Schema.ObjectId, ref: 'Shop' },
  status: {type: String,
    default: 'Not processed',
    enum: ['Not processed' , 'Processing', 'Shipped', 'Delivered', 'Cancelled']}
})

const DeliveryAddressSchema = new mongoose.Schema({
  street: { type: String, required: 'Street is required' },
  city: { type: String, required: 'City is required' },
  state: String,
  zipcode: { type: String, required: 'Zip Code is required' },
  country: { type: String, required: 'Country is required' }
}, { _id: false })

const OrderSchema = new mongoose.Schema({
  products: [OrderLineSchema],
  customer_name: {
    type: String,
    trim: true,
    required: 'Name is required'
  },
  customer_email: {
    type: String,
    trim: true,
    match: [/.+\@.+\..+/, 'Please fill a valid email address'],
    required: 'Email is required'
  },
  delivery_address: {
    type: DeliveryAddressSchema,
    required: function () { return !this.auction }
  },
  payment_id: String,
  payment_status: {
    type: String,
    enum: ['pending', 'paid'],
    default: 'pending'
  },
  auction: {
    type: mongoose.Schema.ObjectId,
    ref: 'Auction'
  },
  updated: Date,
  created: {
    type: Date,
    default: Date.now
  },
  user: {type: mongoose.Schema.ObjectId, ref: 'User'}
})

OrderSchema.index({ auction: 1 }, { unique: true, sparse: true })

const Order = mongoose.model('Order', OrderSchema)

export { Order, OrderLineSchema }
