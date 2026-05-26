require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const { initDb } = require('./database');

const authRoutes      = require('./routes/auth');
const productRoutes   = require('./routes/products');
const categoryRoutes  = require('./routes/categories');
const cartRoutes      = require('./routes/cart');
const orderRoutes     = require('./routes/orders');
const reviewRoutes    = require('./routes/reviews');
const wishlistRoutes  = require('./routes/wishlist');
const couponRoutes    = require('./routes/coupons');
const adminRoutes     = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: '🛒 Ecommerce API is running',
    version: '2.0.0',
    endpoints: {
      auth:       'POST /api/auth/register | POST /api/auth/login | GET|PUT /api/auth/me',
      products:   'GET|POST /api/products | GET|PUT|PATCH|DELETE /api/products/:id | PATCH /api/products/:id/stock | POST /api/products/bulk | DELETE /api/products/:id/permanent',
      categories: 'GET|POST /api/categories | GET|PUT|DELETE /api/categories/:id',
      cart:       'GET|POST|DELETE /api/cart | PUT|DELETE /api/cart/:id',
      orders:     'GET|POST /api/orders | GET /api/orders/:id | PATCH /api/orders/:id/status | PATCH /api/orders/:id/shipping | DELETE /api/orders/:id',
      reviews:    'GET|POST /api/products/:id/reviews | PATCH|DELETE /api/reviews/:id | GET /api/reviews/my',
      wishlist:   'GET|POST|DELETE /api/wishlist | POST /api/wishlist/:id/move-to-cart | DELETE /api/wishlist/:id',
      coupons:    'GET|POST /api/coupons | GET /api/coupons/validate/:code | PATCH|DELETE /api/coupons/:id',
      admin:      'GET /api/admin/dashboard | GET|DELETE /api/admin/users | GET /api/admin/users/:id | PATCH /api/admin/users/:id/role'
    }
  });
});

app.use('/api/auth',      authRoutes);
app.use('/api/products',  productRoutes);
app.use('/api/categories',categoryRoutes);
app.use('/api/cart',      cartRoutes);
app.use('/api/orders',    orderRoutes);
app.use('/api',           reviewRoutes);
app.use('/api/wishlist',  wishlistRoutes);
app.use('/api/coupons',   couponRoutes);
app.use('/api/admin',     adminRoutes);

app.use((req, res) => res.status(404).json({ success: false, message: `Route ${req.method} ${req.url} not found` }));

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Internal server error', error: process.env.NODE_ENV === 'development' ? err.message : undefined });
});

async function start() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`\n🚀 Ecommerce API v2.0 running at http://localhost:${PORT}`);
    console.log(`📋 Health check: GET http://localhost:${PORT}/`);
    console.log(`📖 Environment: ${process.env.NODE_ENV || 'development'}\n`);
  });
}

start().catch(console.error);

module.exports = app;
