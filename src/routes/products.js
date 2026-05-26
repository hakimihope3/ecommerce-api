const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate, authorizeAdmin } = require('../middleware/auth');

const router = express.Router();

// ─── GET /api/products ─── List with search, filter, sort, pagination
router.get('/', (req, res) => {
  try {
    const {
      search, category, minPrice, maxPrice,
      page = 1, limit = 10,
      sort = 'created_at', order = 'DESC',
      inStock
    } = req.query;

    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = ['p.is_active = 1'];
    let params = [];

    if (search)   { where.push("(p.name LIKE ? OR p.description LIKE ?)"); params.push(`%${search}%`, `%${search}%`); }
    if (category) { where.push("c.name = ?");     params.push(category); }
    if (minPrice) { where.push("p.price >= ?");   params.push(parseFloat(minPrice)); }
    if (maxPrice) { where.push("p.price <= ?");   params.push(parseFloat(maxPrice)); }
    if (inStock === 'true') { where.push("p.stock > 0"); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const allowedSorts = { price: 'p.price', name: 'p.name', created_at: 'p.created_at', rating: 'avg_rating', stock: 'p.stock' };
    const sortCol = allowedSorts[sort] || 'p.created_at';
    const sortOrder = order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

    const products = dbAll(`
      SELECT p.*, c.name AS category_name,
        ROUND(COALESCE(AVG(r.rating), 0), 1) AS avg_rating,
        COUNT(DISTINCT r.id) AS review_count
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN reviews r ON p.id = r.product_id
      ${whereClause}
      GROUP BY p.id
      ORDER BY ${sortCol} ${sortOrder}
      LIMIT ? OFFSET ?
    `, [...params, parseInt(limit), offset]);

    const { total } = dbGet(`SELECT COUNT(DISTINCT p.id) AS total FROM products p LEFT JOIN categories c ON p.category_id = c.id ${whereClause}`, params);

    res.json({
      success: true,
      data: products,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
    });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── GET /api/products/:id ─── Single product with reviews
router.get('/:id', (req, res) => {
  try {
    const product = dbGet(`
      SELECT p.*, c.name AS category_name,
        ROUND(COALESCE(AVG(r.rating), 0), 1) AS avg_rating,
        COUNT(DISTINCT r.id) AS review_count
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN reviews r ON p.id = r.product_id
      WHERE p.id = ? AND p.is_active = 1
      GROUP BY p.id
    `, [req.params.id]);

    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const reviews = dbAll(`
      SELECT r.*, u.name AS reviewer_name
      FROM reviews r JOIN users u ON r.user_id = u.id
      WHERE r.product_id = ? ORDER BY r.created_at DESC LIMIT 5
    `, [req.params.id]);

    res.json({ success: true, data: { ...product, recent_reviews: reviews } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── POST /api/products ─── Create product (admin)
router.post('/', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { name, description, price, stock, category_id, image_url } = req.body;
    if (!name || price === undefined) return res.status(400).json({ success: false, message: 'Name and price are required' });
    if (parseFloat(price) < 0) return res.status(400).json({ success: false, message: 'Price cannot be negative' });

    const id = uuidv4();
    dbRun(
      'INSERT INTO products (id, name, description, price, stock, category_id, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, name, description || null, parseFloat(price), parseInt(stock) || 0, category_id || null, image_url || null]
    );
    const product = dbGet('SELECT * FROM products WHERE id = ?', [id]);
    res.status(201).json({ success: true, message: 'Product created successfully', data: product });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── POST /api/products/bulk ─── Bulk create products (admin)
router.post('/bulk', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { products } = req.body;
    if (!Array.isArray(products) || !products.length) return res.status(400).json({ success: false, message: 'Provide an array of products' });

    const created = [];
    for (const p of products) {
      if (!p.name || p.price === undefined) continue;
      const id = uuidv4();
      dbRun(
        'INSERT INTO products (id, name, description, price, stock, category_id, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, p.name, p.description || null, parseFloat(p.price), parseInt(p.stock) || 0, p.category_id || null, p.image_url || null]
      );
      created.push(dbGet('SELECT * FROM products WHERE id = ?', [id]));
    }
    res.status(201).json({ success: true, message: `${created.length} products created`, data: created });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── PUT /api/products/:id ─── Full update (admin)
router.put('/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const product = dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const { name, description, price, stock, category_id, image_url, is_active } = req.body;
    dbRun(`
      UPDATE products SET name=?, description=?, price=?, stock=?, category_id=?, image_url=?, is_active=?, updated_at=datetime('now')
      WHERE id=?
    `, [
      name ?? product.name,
      description !== undefined ? description : product.description,
      price !== undefined ? parseFloat(price) : product.price,
      stock !== undefined ? parseInt(stock) : product.stock,
      category_id !== undefined ? category_id : product.category_id,
      image_url !== undefined ? image_url : product.image_url,
      is_active !== undefined ? (is_active ? 1 : 0) : product.is_active,
      req.params.id
    ]);
    res.json({ success: true, message: 'Product updated', data: dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]) });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── PATCH /api/products/:id ─── Partial update (admin)
router.patch('/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const product = dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const fields = [];
    const values = [];
    const allowed = ['name', 'description', 'price', 'stock', 'category_id', 'image_url', 'is_active'];

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        fields.push(`${key} = ?`);
        values.push(key === 'price' ? parseFloat(req.body[key]) : key === 'stock' ? parseInt(req.body[key]) : key === 'is_active' ? (req.body[key] ? 1 : 0) : req.body[key]);
      }
    }
    if (!fields.length) return res.status(400).json({ success: false, message: 'No valid fields to update' });

    fields.push("updated_at = datetime('now')");
    dbRun(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`, [...values, req.params.id]);
    res.json({ success: true, message: 'Product partially updated', data: dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]) });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── PATCH /api/products/:id/stock ─── Update stock only (admin)
router.patch('/:id/stock', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { stock, operation } = req.body; // operation: 'set' | 'increment' | 'decrement'
    const product = dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    let newStock;
    if (operation === 'increment') newStock = product.stock + parseInt(stock);
    else if (operation === 'decrement') newStock = Math.max(0, product.stock - parseInt(stock));
    else newStock = parseInt(stock);

    dbRun("UPDATE products SET stock = ?, updated_at = datetime('now') WHERE id = ?", [newStock, req.params.id]);
    res.json({ success: true, message: 'Stock updated', data: { id: req.params.id, previous_stock: product.stock, new_stock: newStock } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── DELETE /api/products/:id ─── Soft delete (admin)
router.delete('/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const product = dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    dbRun("UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?", [req.params.id]);
    res.json({ success: true, message: 'Product deleted (soft)' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── DELETE /api/products/:id/permanent ─── Hard delete (admin)
router.delete('/:id/permanent', authenticate, authorizeAdmin, (req, res) => {
  try {
    const product = dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    dbRun('DELETE FROM reviews WHERE product_id = ?', [req.params.id]);
    dbRun('DELETE FROM cart WHERE product_id = ?', [req.params.id]);
    dbRun('DELETE FROM wishlist WHERE product_id = ?', [req.params.id]);
    dbRun('DELETE FROM products WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Product permanently deleted' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = router;
