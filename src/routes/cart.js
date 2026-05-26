const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// GET /api/cart
router.get('/', authenticate, (req, res) => {
  try {
    const items = dbAll(`
      SELECT c.id, c.quantity, c.created_at,
        p.id as product_id, p.name, p.price, p.image_url, p.stock,
        (c.quantity * p.price) as subtotal
      FROM cart c
      JOIN products p ON c.product_id = p.id
      WHERE c.user_id = ?
    `, [req.user.id]);

    const total = items.reduce((sum, item) => sum + item.subtotal, 0);
    res.json({ success: true, data: { items, total, item_count: items.length } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/cart
router.post('/', authenticate, (req, res) => {
  try {
    const { product_id, quantity = 1 } = req.body;
    if (!product_id) return res.status(400).json({ success: false, message: 'product_id is required' });

    const product = dbGet('SELECT * FROM products WHERE id = ? AND is_active = 1', [product_id]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const qty = parseInt(quantity);
    if (qty < 1) return res.status(400).json({ success: false, message: 'Quantity must be at least 1' });
    if (qty > product.stock) return res.status(400).json({ success: false, message: `Only ${product.stock} items in stock` });

    const existing = dbGet('SELECT * FROM cart WHERE user_id = ? AND product_id = ?', [req.user.id, product_id]);

    if (existing) {
      dbRun('UPDATE cart SET quantity = ? WHERE user_id = ? AND product_id = ?', [qty, req.user.id, product_id]);
    } else {
      dbRun('INSERT INTO cart (id, user_id, product_id, quantity) VALUES (?, ?, ?, ?)', [uuidv4(), req.user.id, product_id, qty]);
    }

    const item = dbGet(`
      SELECT c.id, c.quantity, p.id as product_id, p.name, p.price, p.image_url
      FROM cart c JOIN products p ON c.product_id = p.id
      WHERE c.user_id = ? AND c.product_id = ?
    `, [req.user.id, product_id]);

    res.status(201).json({ success: true, message: existing ? 'Cart updated' : 'Item added to cart', data: item });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT /api/cart/:id
router.put('/:id', authenticate, (req, res) => {
  try {
    const { quantity } = req.body;
    const item = dbGet('SELECT * FROM cart WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!item) return res.status(404).json({ success: false, message: 'Cart item not found' });

    const qty = parseInt(quantity);
    if (qty < 1) return res.status(400).json({ success: false, message: 'Quantity must be at least 1' });

    const product = dbGet('SELECT stock FROM products WHERE id = ?', [item.product_id]);
    if (qty > product.stock) return res.status(400).json({ success: false, message: `Only ${product.stock} items in stock` });

    dbRun('UPDATE cart SET quantity = ? WHERE id = ?', [qty, req.params.id]);
    res.json({ success: true, message: 'Cart updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/cart/:id
router.delete('/:id', authenticate, (req, res) => {
  try {
    const item = dbGet('SELECT * FROM cart WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!item) return res.status(404).json({ success: false, message: 'Cart item not found' });
    dbRun('DELETE FROM cart WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Item removed from cart' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/cart (clear all)
router.delete('/', authenticate, (req, res) => {
  try {
    dbRun('DELETE FROM cart WHERE user_id = ?', [req.user.id]);
    res.json({ success: true, message: 'Cart cleared' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
