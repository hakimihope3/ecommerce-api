# 🛒 Ecommerce REST API

A full-featured ecommerce REST API built with **Node.js**, **Express**, and **SQLite** (via sql.js — no native dependencies).

## Features

- 🔐 JWT Authentication (register, login, profile)
- 📦 Product management with search, filter & pagination
- 🗂️ Category management
- 🛒 Shopping cart
- 📋 Order management with stock control
- ⭐ Product reviews & ratings
- 👨‍💼 Admin dashboard with stats
- 🛡️ Security (helmet, CORS, bcrypt)
- 📝 Request logging (morgan)

---

## Quick Start

```bash
# 1. Clone the repo
git clone https://github.com/YOUR_USERNAME/ecommerce-api.git
cd ecommerce-api

# 2. Install dependencies
npm install

# 3. Set up environment
cp .env.example .env
# Edit .env and set a strong JWT_SECRET

# 4. Seed the database with demo data
node seed.js

# 5. Start the server
npm start
# → API running at http://localhost:3000
```

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Server port |
| `JWT_SECRET` | *(required)* | Secret for JWT signing |
| `JWT_EXPIRES_IN` | `7d` | Token expiry |
| `NODE_ENV` | `development` | Environment |

---

## API Endpoints

### 🔐 Auth
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | No | Register a new user |
| POST | `/api/auth/login` | No | Login & get token |
| GET | `/api/auth/me` | ✅ | Get current user |
| PUT | `/api/auth/me` | ✅ | Update profile |

### 📦 Products
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/products` | No | List products (search, filter, paginate) |
| GET | `/api/products/:id` | No | Get product details |
| POST | `/api/products` | Admin | Create product |
| PUT | `/api/products/:id` | Admin | Update product |
| DELETE | `/api/products/:id` | Admin | Soft delete product |

**Query params for GET /api/products:**
- `search` — name search
- `category` — filter by category name
- `minPrice` / `maxPrice` — price range
- `page` / `limit` — pagination
- `sort` — `price`, `name`, `created_at`
- `order` — `ASC` or `DESC`

### 🗂️ Categories
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/categories` | No | List all categories |
| GET | `/api/categories/:id` | No | Category + its products |
| POST | `/api/categories` | Admin | Create category |
| PUT | `/api/categories/:id` | Admin | Update category |
| DELETE | `/api/categories/:id` | Admin | Delete category |

### 🛒 Cart
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/cart` | ✅ | View cart |
| POST | `/api/cart` | ✅ | Add/update item |
| PUT | `/api/cart/:id` | ✅ | Update quantity |
| DELETE | `/api/cart/:id` | ✅ | Remove item |
| DELETE | `/api/cart` | ✅ | Clear cart |

### 📋 Orders
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/orders` | ✅ | List orders (own / all for admin) |
| GET | `/api/orders/:id` | ✅ | Order details with items |
| POST | `/api/orders` | ✅ | Checkout from cart |
| PATCH | `/api/orders/:id/status` | Admin | Update order status |

**Order statuses:** `pending` → `processing` → `shipped` → `delivered` / `cancelled`

### ⭐ Reviews
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/products/:id/reviews` | No | Get product reviews |
| POST | `/api/products/:id/reviews` | ✅ | Submit review (1-5 stars) |
| DELETE | `/api/reviews/:id` | ✅ | Delete own review (or admin) |

### 👨‍💼 Admin
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/admin/dashboard` | Admin | Stats, top products, recent orders |
| GET | `/api/admin/users` | Admin | List all users |
| PATCH | `/api/admin/users/:id/role` | Admin | Change user role |

---

## Response Format

All responses follow this format:

```json
{
  "success": true,
  "message": "Operation description",
  "data": { ... },
  "pagination": { "page": 1, "limit": 10, "total": 50, "pages": 5 }
}
```

---

## Demo Credentials (after seeding)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@shop.com` | `admin123` |
| Customer | `jane@example.com` | `customer123` |

---

## Example Requests

### Register
```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name": "John", "email": "john@example.com", "password": "password123"}'
```

### Login
```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "admin@shop.com", "password": "admin123"}'
```

### List Products
```bash
curl "http://localhost:3000/api/products?search=phone&maxPrice=300&page=1&limit=5"
```

### Add to Cart
```bash
curl -X POST http://localhost:3000/api/cart \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"product_id": "PRODUCT_ID", "quantity": 2}'
```

### Place Order
```bash
curl -X POST http://localhost:3000/api/orders \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"shipping_address": "123 Main St, Lagos, Nigeria"}'
```

---

## Tech Stack

- **Runtime:** Node.js
- **Framework:** Express.js
- **Database:** SQLite (sql.js — pure JS, no native deps)
- **Auth:** JWT + bcryptjs
- **Security:** helmet, cors
- **Logging:** morgan

---

## License

MIT
