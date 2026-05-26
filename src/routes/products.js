const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate, authorizeAdmin } = require('../middleware/auth');

const router = express.Router();

// GET /api/products - list with search, filter, pagination
router.get('/', (req, res) => {
  try {
    const { search, category, minPrice, maxPrice, page = 1, limit = 10, sort = 'created_at', order = 'DESC' } = req.query;

    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = ['p.is_active = 1'];
    let params = [];

    if (search) { where.push("p.name LIKE ?"); params.push(`%${search}%`); }
    if (category) { where.push("c.name = ?"); params.push(category); }
    if (minPrice) { where.push("p.price >= ?"); params.push(parseFloat(minPrice)); }
    if (maxPrice) { where.push("p.price <= ?"); params.push(parseFloat(maxPrice)); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const allowedSorts = ['price', 'name', 'created_at'];
    const sortCol = allowedSorts.includes(sort) ? `p.${sort}` : 'p.created_at';
    const sortOrder = order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

    const query = `
      SELECT p.*, c.name as category_name,
        COALESCE(AVG(r.rating), 0) as avg_rating,
        COUNT(DISTINCT r.id) as review_count
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN reviews r ON p.id = r.product_id
      ${whereClause}
      GROUP BY p.id
      ORDER BY ${sortCol} ${sortOrder}
      LIMIT ? OFFSET ?
    `;
    const products = dbAll(query, [...params, parseInt(limit), offset]);

    const countQuery = `SELECT COUNT(DISTINCT p.id) as total FROM products p LEFT JOIN categories c ON p.category_id = c.id ${whereClause}`;
    const countResult = dbGet(countQuery, params);
    const total = countResult ? countResult.total : 0;

    res.json({
      success: true,
      data: products,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/products/:id
router.get('/:id', (req, res) => {
  try {
    const product = dbGet(`
      SELECT p.*, c.name as category_name,
        COALESCE(AVG(r.rating), 0) as avg_rating,
        COUNT(DISTINCT r.id) as review_count
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN reviews r ON p.id = r.product_id
      WHERE p.id = ? AND p.is_active = 1
      GROUP BY p.id
    `, [req.params.id]);

    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, data: product });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/products (admin)
router.post('/', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { name, description, price, stock, category_id, image_url } = req.body;
    if (!name || !price) return res.status(400).json({ success: false, message: 'Name and price are required' });

    const id = uuidv4();
    dbRun(
      'INSERT INTO products (id, name, description, price, stock, category_id, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, name, description || null, parseFloat(price), parseInt(stock) || 0, category_id || null, image_url || null]
    );
    const product = dbGet('SELECT * FROM products WHERE id = ?', [id]);
    res.status(201).json({ success: true, message: 'Product created', data: product });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT /api/products/:id (admin)
router.put('/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { name, description, price, stock, category_id, image_url, is_active } = req.body;
    const product = dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    dbRun(`
      UPDATE products SET
        name = ?, description = ?, price = ?, stock = ?,
        category_id = ?, image_url = ?, is_active = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `, [
      name || product.name,
      description !== undefined ? description : product.description,
      price !== undefined ? parseFloat(price) : product.price,
      stock !== undefined ? parseInt(stock) : product.stock,
      category_id !== undefined ? category_id : product.category_id,
      image_url !== undefined ? image_url : product.image_url,
      is_active !== undefined ? (is_active ? 1 : 0) : product.is_active,
      req.params.id
    ]);

    const updated = dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Product updated', data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/products/:id (admin - soft delete)
router.delete('/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const product = dbGet('SELECT id FROM products WHERE id = ?', [req.params.id]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    dbRun("UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?", [req.params.id]);
    res.json({ success: true, message: 'Product deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
