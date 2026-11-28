const bcrypt = require('bcryptjs')
const mongoose = require('mongoose')

const mongoUri = process.env.MONGODB_URI ||
  process.env.MONGO_HOST ||
  `mongodb://${process.env.IP || 'localhost'}:${process.env.MONGO_PORT || '27017'}/mernproject`

const password = 'Test123!'

const sampleUsers = [
  {
    name: 'Demo Seller',
    email: 'seller@example.com',
    seller: true
  },
  {
    name: 'Second Demo Seller',
    email: 'seller2@example.com',
    seller: true
  },
  {
    name: 'Demo Customer',
    email: 'customer@example.com',
    seller: false
  }
]

const run = async () => {
  await mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  })

  const db = mongoose.connection.db
  const hashedPassword = await bcrypt.hash(password, 10)
  const users = new Map()

  for (const values of sampleUsers) {
    const result = await db.collection('users').findOneAndUpdate(
      { email: values.email },
      {
        $set: {
          name: values.name,
          email: values.email,
          hashed_password: hashedPassword,
          seller: values.seller,
          updated: new Date()
        },
        $setOnInsert: {
          created: new Date()
        },
        $unset: {
          salt: ''
        }
      },
      { upsert: true, returnOriginal: false }
    )
    users.set(values.email, result.value)
  }

  const seller = users.get('seller@example.com')
  const seller2 = users.get('seller2@example.com')
  const customer = users.get('customer@example.com')

  const shops = [
    {
      key: 'demo-tech-shop',
      name: 'Demo Tech Shop',
      description: 'Phones, accessories, and desk essentials.',
      owner: seller._id
    },
    {
      key: 'demo-home-shop',
      name: 'Demo Home and Garden',
      description: 'Useful items for everyday home and garden projects.',
      owner: seller2._id
    }
  ]

  const shopIds = new Map()
  for (const shop of shops) {
    const result = await db.collection('shops').findOneAndUpdate(
      { name: shop.name },
      {
        $set: {
          name: shop.name,
          description: shop.description,
          owner: shop.owner,
          updated: new Date()
        },
        $setOnInsert: {
          created: new Date()
        }
      },
      { upsert: true, returnOriginal: false }
    )
    shopIds.set(shop.key, result.value)
  }

  const techShop = shopIds.get('demo-tech-shop')
  const homeShop = shopIds.get('demo-home-shop')

  const products = [
    ['Wireless Headphones', 'Comfortable Bluetooth headphones.', 'Electronics', 12, 79.99, techShop._id],
    ['Mechanical Keyboard', 'Compact keyboard for work and gaming.', 'Electronics', 8, 129.99, techShop._id],
    ['USB-C Charging Cable', 'Braided 2-meter USB-C cable.', 'Accessories', 30, 14.99, techShop._id],
    ['Ceramic Planter', 'Small ceramic planter for indoor plants.', 'Garden', 15, 24.99, homeShop._id],
    ['Garden Hand Tool Set', 'Three-piece set for light gardening.', 'Garden', 10, 34.99, homeShop._id],
    ['Cotton Table Runner', 'Reusable cotton runner in natural color.', 'Home', 20, 19.99, homeShop._id]
  ]

  const productIds = []
  for (const [name, description, category, quantity, price, shopId] of products) {
    const result = await db.collection('products').findOneAndUpdate(
      { name, shop: shopId },
      {
        $set: {
          name,
          description,
          category,
          quantity,
          price,
          shop: shopId,
          updated: new Date()
        },
        $setOnInsert: {
          created: new Date()
        }
      },
      { upsert: true, returnOriginal: false }
    )
    productIds.push(result.value)
  }

  const now = new Date()
  const auctions = [
    {
      itemName: 'Vintage Wristwatch',
      description: 'A restored mechanical watch in working condition.',
      seller: seller._id,
      startingBid: 50,
      highestBid: 75,
      highestBidder: customer._id,
      bidEnd: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)
    },
    {
      itemName: 'Artist Desk Lamp',
      description: 'Adjustable metal desk lamp for reading or drawing.',
      seller: seller2._id,
      startingBid: 20,
      highestBid: 32,
      highestBidder: customer._id,
      bidEnd: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    }
  ]

  const auctionIds = []
  for (const auction of auctions) {
    const result = await db.collection('auctions').findOneAndUpdate(
      { itemName: auction.itemName, seller: auction.seller },
      {
        $set: {
          itemName: auction.itemName,
          description: auction.description,
          seller: auction.seller,
          startingBid: auction.startingBid,
          highestBid: auction.highestBid,
          highestBidder: auction.highestBidder,
          bidEnd: auction.bidEnd,
          settlementStatus: 'pending',
          updated: now
        },
        $setOnInsert: {
          bidStart: now,
          created: now
        }
      },
      { upsert: true, returnOriginal: false }
    )
    auctionIds.push(result.value)
  }

  for (const auction of auctionIds) {
    const bidAmount = auction.highestBid
    const bidResult = await db.collection('bids').findOneAndUpdate(
      { auction: auction._id, bidder: auction.highestBidder, legacyBidId: 'demo-highest-bid' },
      {
        $set: {
          auction: auction._id,
          bidder: auction.highestBidder,
          bid: bidAmount,
          time: now,
          status: 'accepted',
          legacyBidId: 'demo-highest-bid'
        }
      },
      { upsert: true, returnOriginal: false }
    )
    await db.collection('auctions').updateOne(
      { _id: auction._id },
      { $set: { bids: [bidResult.value._id] } }
    )
  }

  const headphones = productIds[0]
  await db.collection('orders').updateOne(
    {
      customer_email: customer.email,
      'products.product': headphones._id
    },
    {
      $set: {
        products: [{
          product: headphones._id,
          productName: headphones.name,
          unitPrice: headphones.price,
          quantity: 1,
          shop: techShop._id,
          status: 'Processing'
        }],
        customer_name: customer.name,
        customer_email: customer.email,
        delivery_address: {
          street: '123 Demo Street',
          city: 'Testville',
          state: 'Demo',
          zipcode: '12345',
          country: 'USA'
        },
        payment_status: 'paid',
        payment_id: 'demo-payment',
        user: customer._id,
        updated: now
      },
      $setOnInsert: {
        created: now
      }
    },
    { upsert: true }
  )

  console.log('Sample data seeded successfully.')
  console.log('Accounts:')
  console.log(`  Seller:   seller@example.com / ${password}`)
  console.log(`  Seller 2: seller2@example.com / ${password}`)
  console.log(`  Customer: customer@example.com / ${password}`)
  await mongoose.disconnect()
}

run().catch(async (error) => {
  console.error('Failed to seed sample data:', error)
  await mongoose.disconnect()
  process.exitCode = 1
})
