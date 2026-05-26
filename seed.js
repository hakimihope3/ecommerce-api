require('dotenv').config();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { initDb, dbRun, dbGet } = require('./src/database');

async function seed() {
  await initDb();
  console.log('🌱 Seeding database...');

  // Admin user
  const adminId = uuidv4();
  const adminPwd = await bcrypt.hash('admin123', 10);
  try {
    dbRun('INSERT INTO users (id, name, email, password, role) VALUES (?, ?, ?, ?, ?)',
      [adminId, 'Admin User', 'admin@shop.com', adminPwd, 'admin']);
    console.log('✅ Admin: admin@shop.com / admin123');
  } catch { console.log('ℹ️  Admin already exists'); }

  // Customer user
  const custId = uuidv4();
  const custPwd = await bcrypt.hash('customer123', 10);
  try {
    dbRun('INSERT INTO users (id, name, email, password, role) VALUES (?, ?, ?, ?, ?)',
      [custId, 'Jane Doe', 'jane@example.com', custPwd, 'customer']);
    console.log('✅ Customer: jane@example.com / customer123');
  } catch { console.log('ℹ️  Customer already exists'); }

  // Categories
  const cats = [
    { id: uuidv4(), name: 'Electronics', description: 'Gadgets and electronic devices' },
    { id: uuidv4(), name: 'Clothing', description: 'Fashion and apparel' },
    { id: uuidv4(), name: 'Books', description: 'Books and publications' },
    { id: uuidv4(), name: 'Home & Garden', description: 'Home improvement and garden supplies' },
  ];

  for (const cat of cats) {
    try {
      dbRun('INSERT INTO categories (id, name, description) VALUES (?, ?, ?)', [cat.id, cat.name, cat.description]);
    } catch {}
  }
  console.log('✅ Categories seeded');

  // Products
  const elecId = dbGet('SELECT id FROM categories WHERE name = "Electronics"')?.id;
  const clothId = dbGet('SELECT id FROM categories WHERE name = "Clothing"')?.id;
  const bookId = dbGet('SELECT id FROM categories WHERE name = "Books"')?.id;

  const products = [
    { name: 'Wireless Headphones', description: 'Premium noise-cancelling headphones', price: 199.99, stock: 50, category_id: elecId },
    { name: 'Smart Watch', description: 'Feature-rich smartwatch with health tracking', price: 299.99, stock: 30, category_id: elecId },
    { name: 'USB-C Hub', description: '7-in-1 multiport USB-C hub', price: 49.99, stock: 100, category_id: elecId },
    { name: 'Classic T-Shirt', description: '100% cotton comfortable t-shirt', price: 19.99, stock: 200, category_id: clothId },
    { name: 'Denim Jeans', description: 'Slim fit denim jeans', price: 59.99, stock: 80, category_id: clothId },
    { name: 'Running Shoes', description: 'Lightweight running shoes', price: 89.99, stock: 60, category_id: clothId },
    { name: 'JavaScript: The Good Parts', description: 'Essential JS programming guide', price: 29.99, stock: 40, category_id: bookId },
    { name: 'Clean Code', description: 'A handbook of agile software craftsmanship', price: 34.99, stock: 35, category_id: bookId },
  ];

  for (const p of products) {
    try {
      dbRun('INSERT INTO products (id, name, description, price, stock, category_id) VALUES (?, ?, ?, ?, ?, ?)',
        [uuidv4(), p.name, p.description, p.price, p.stock, p.category_id]);
    } catch {}
  }
  console.log('✅ Products seeded');
  console.log('\n🎉 Seeding complete! Start the server with: npm start\n');
  process.exit(0);
}

seed().catch(console.error);

// Re-run extended seed (coupons) — safe to call on existing DB
async function seedExtras() {
  const { initDb, dbRun } = require('./src/database');
  await initDb();
  const { v4: uuidv4 } = require('uuid');
  try {
    dbRun('INSERT INTO coupons (id, code, discount_type, discount_value, min_order_amount, max_uses) VALUES (?, ?, ?, ?, ?, ?)',
      [uuidv4(), 'SAVE10', 'percentage', 10, 0, 100]);
    dbRun('INSERT INTO coupons (id, code, discount_type, discount_value, min_order_amount) VALUES (?, ?, ?, ?, ?)',
      [uuidv4(), 'FLAT20', 'fixed', 20, 50]);
    console.log('✅ Coupons: SAVE10 (10% off) | FLAT20 ($20 off orders over $50)');
  } catch { console.log('ℹ️  Coupons already seeded'); }
}
