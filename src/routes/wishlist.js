const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// ─── GET /api/wishlist ─── Get my wishlist
router.get('/', authenticate, (req, res) => {
  try {
    const items = dbAll(`
      SELECT w.id, w.created_at, p.id AS product_id, p.name, p.price, p.image_url, p.stock,
        ROUND(COALESCE(AVG(r.rating), 0), 1) AS avg_rating
      FROM wishlist w
      JOIN products p ON w.product_id = p.id
      LEFT JOIN reviews r ON p.id = r.product_id
      WHERE w.user_id = ? AND p.is_active = 1
      GROUP BY w.id
      ORDER BY w.created_at DESC
    `, [req.user.id]);
    res.json({ success: true, data: items, count: items.length });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── POST /api/wishlist ─── Add to wishlist
router.post('/', authenticate, (req, res) => {
  try {
    const { product_id } = req.body;
    if (!product_id) return res.status(400).json({ success: false, message: 'product_id is required' });

    const product = dbGet('SELECT id, name FROM products WHERE id = ? AND is_active = 1', [product_id]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const existing = dbGet('SELECT id FROM wishlist WHERE user_id = ? AND product_id = ?', [req.user.id, product_id]);
    if (existing) return res.status(409).json({ success: false, message: 'Product already in wishlist' });

    const id = uuidv4();
    dbRun('INSERT INTO wishlist (id, user_id, product_id) VALUES (?, ?, ?)', [id, req.user.id, product_id]);
    res.status(201).json({ success: true, message: `"${product.name}" added to wishlist` });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── POST /api/wishlist/:id/move-to-cart ─── Move item to cart
router.post('/:id/move-to-cart', authenticate, (req, res) => {
  try {
    const item = dbGet('SELECT * FROM wishlist WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!item) return res.status(404).json({ success: false, message: 'Wishlist item not found' });

    const product = dbGet('SELECT * FROM products WHERE id = ? AND is_active = 1', [item.product_id]);
    if (!product) return res.status(404).json({ success: false, message: 'Product no longer available' });
    if (product.stock < 1) return res.status(400).json({ success: false, message: 'Product is out of stock' });

    const inCart = dbGet('SELECT id FROM cart WHERE user_id = ? AND product_id = ?', [req.user.id, item.product_id]);
    if (inCart) {
      dbRun('UPDATE cart SET quantity = quantity + 1 WHERE user_id = ? AND product_id = ?', [req.user.id, item.product_id]);
    } else {
      dbRun('INSERT INTO cart (id, user_id, product_id, quantity) VALUES (?, ?, ?, 1)', [uuidv4(), req.user.id, item.product_id]);
    }

    dbRun('DELETE FROM wishlist WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Item moved to cart' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── DELETE /api/wishlist/:id ─── Remove single item
router.delete('/:id', authenticate, (req, res) => {
  try {
    const item = dbGet('SELECT id FROM wishlist WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!item) return res.status(404).json({ success: false, message: 'Wishlist item not found' });
    dbRun('DELETE FROM wishlist WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Item removed from wishlist' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── DELETE /api/wishlist ─── Clear entire wishlist
router.delete('/', authenticate, (req, res) => {
  try {
    dbRun('DELETE FROM wishlist WHERE user_id = ?', [req.user.id]);
    res.json({ success: true, message: 'Wishlist cleared' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = router;
