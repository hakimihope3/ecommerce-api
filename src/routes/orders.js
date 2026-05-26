const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate, authorizeAdmin } = require('../middleware/auth');

const router = express.Router();

// GET /api/orders (admin: all; customer: own)
router.get('/', authenticate, (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [];
    let params = [];

    if (req.user.role !== 'admin') { where.push('o.user_id = ?'); params.push(req.user.id); }
    if (status) { where.push('o.status = ?'); params.push(status); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const orders = dbAll(`
      SELECT o.*, u.name as customer_name, u.email as customer_email,
        COUNT(oi.id) as item_count
      FROM orders o
      JOIN users u ON o.user_id = u.id
      LEFT JOIN order_items oi ON o.id = oi.order_id
      ${whereClause}
      GROUP BY o.id
      ORDER BY o.created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, parseInt(limit), offset]);

    res.json({ success: true, data: orders, pagination: { page: parseInt(page), limit: parseInt(limit) } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/orders/:id
router.get('/:id', authenticate, (req, res) => {
  try {
    const order = dbGet(`
      SELECT o.*, u.name as customer_name, u.email as customer_email
      FROM orders o JOIN users u ON o.user_id = u.id
      WHERE o.id = ?
    `, [req.params.id]);

    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    if (req.user.role !== 'admin' && order.user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const items = dbAll(`
      SELECT oi.*, p.name as product_name, p.image_url
      FROM order_items oi JOIN products p ON oi.product_id = p.id
      WHERE oi.order_id = ?
    `, [req.params.id]);

    res.json({ success: true, data: { ...order, items } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/orders (checkout from cart)
router.post('/', authenticate, (req, res) => {
  try {
    const { shipping_address } = req.body;
    if (!shipping_address) return res.status(400).json({ success: false, message: 'Shipping address is required' });

    const cartItems = dbAll(`
      SELECT c.quantity, p.id as product_id, p.name, p.price, p.stock
      FROM cart c JOIN products p ON c.product_id = p.id
      WHERE c.user_id = ? AND p.is_active = 1
    `, [req.user.id]);

    if (!cartItems.length) return res.status(400).json({ success: false, message: 'Cart is empty' });

    // Check stock
    for (const item of cartItems) {
      if (item.quantity > item.stock) {
        return res.status(400).json({ success: false, message: `Insufficient stock for "${item.name}"` });
      }
    }

    const total = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const orderId = uuidv4();

    dbRun(
      'INSERT INTO orders (id, user_id, total_amount, shipping_address, status) VALUES (?, ?, ?, ?, ?)',
      [orderId, req.user.id, total, shipping_address, 'pending']
    );

    for (const item of cartItems) {
      dbRun(
        'INSERT INTO order_items (id, order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?, ?)',
        [uuidv4(), orderId, item.product_id, item.quantity, item.price]
      );
      dbRun('UPDATE products SET stock = stock - ? WHERE id = ?', [item.quantity, item.product_id]);
    }

    // Clear cart
    dbRun('DELETE FROM cart WHERE user_id = ?', [req.user.id]);

    const order = dbGet('SELECT * FROM orders WHERE id = ?', [orderId]);
    res.status(201).json({ success: true, message: 'Order placed successfully', data: order });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/orders/:id/status (admin)
router.patch('/:id/status', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: `Status must be one of: ${validStatuses.join(', ')}` });
    }

    const order = dbGet('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

    dbRun("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?", [status, req.params.id]);

    // If cancelled, restore stock
    if (status === 'cancelled' && order.status !== 'cancelled') {
      const items = dbAll('SELECT * FROM order_items WHERE order_id = ?', [req.params.id]);
      for (const item of items) {
        dbRun('UPDATE products SET stock = stock + ? WHERE id = ?', [item.quantity, item.product_id]);
      }
    }

    const updated = dbGet('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Order status updated', data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
