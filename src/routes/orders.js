const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate, authorizeAdmin } = require('../middleware/auth');

const router = express.Router();

const VALID_STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];

// ─── GET /api/orders ─── List orders (own for customer, all for admin)
router.get('/', authenticate, (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];

    if (req.user.role !== 'admin') { where.push('o.user_id = ?'); params.push(req.user.id); }
    if (status) { where.push('o.status = ?'); params.push(status); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const orders = dbAll(`
      SELECT o.*, u.name AS customer_name, u.email AS customer_email, COUNT(oi.id) AS item_count
      FROM orders o
      JOIN users u ON o.user_id = u.id
      LEFT JOIN order_items oi ON o.id = oi.order_id
      ${whereClause}
      GROUP BY o.id ORDER BY o.created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, parseInt(limit), offset]);

    const { total } = dbGet(`SELECT COUNT(*) AS total FROM orders o ${whereClause}`, params) || { total: 0 };
    res.json({ success: true, data: orders, pagination: { page: parseInt(page), limit: parseInt(limit), total } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── GET /api/orders/:id ─── Order detail with items
router.get('/:id', authenticate, (req, res) => {
  try {
    const order = dbGet(`
      SELECT o.*, u.name AS customer_name, u.email AS customer_email
      FROM orders o JOIN users u ON o.user_id = u.id WHERE o.id = ?
    `, [req.params.id]);

    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    if (req.user.role !== 'admin' && order.user_id !== req.user.id) return res.status(403).json({ success: false, message: 'Access denied' });

    const items = dbAll(`
      SELECT oi.*, p.name AS product_name, p.image_url
      FROM order_items oi JOIN products p ON oi.product_id = p.id
      WHERE oi.order_id = ?
    `, [req.params.id]);

    res.json({ success: true, data: { ...order, items } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── POST /api/orders ─── Checkout from cart
router.post('/', authenticate, (req, res) => {
  try {
    const { shipping_address, coupon_code } = req.body;
    if (!shipping_address) return res.status(400).json({ success: false, message: 'Shipping address is required' });

    const cartItems = dbAll(`
      SELECT c.quantity, p.id AS product_id, p.name, p.price, p.stock
      FROM cart c JOIN products p ON c.product_id = p.id
      WHERE c.user_id = ? AND p.is_active = 1
    `, [req.user.id]);

    if (!cartItems.length) return res.status(400).json({ success: false, message: 'Cart is empty' });

    for (const item of cartItems) {
      if (item.quantity > item.stock) return res.status(400).json({ success: false, message: `Insufficient stock for "${item.name}"` });
    }

    let total = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    let discount = 0;

    // Apply coupon if provided
    if (coupon_code) {
      const coupon = dbGet(`
        SELECT * FROM coupons WHERE code = ? AND is_active = 1
        AND (expires_at IS NULL OR expires_at > datetime('now'))
        AND (max_uses IS NULL OR used_count < max_uses)
      `, [coupon_code.toUpperCase()]);

      if (!coupon) return res.status(400).json({ success: false, message: 'Invalid or expired coupon code' });
      if (total < coupon.min_order_amount) return res.status(400).json({ success: false, message: `Minimum order amount for this coupon is $${coupon.min_order_amount}` });

      discount = coupon.discount_type === 'percentage'
        ? (total * coupon.discount_value) / 100
        : Math.min(coupon.discount_value, total);

      total = Math.max(0, total - discount);
      dbRun('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?', [coupon.id]);
    }

    const orderId = uuidv4();
    dbRun('INSERT INTO orders (id, user_id, total_amount, shipping_address, status) VALUES (?, ?, ?, ?, ?)',
      [orderId, req.user.id, total, shipping_address, 'pending']);

    for (const item of cartItems) {
      dbRun('INSERT INTO order_items (id, order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?, ?)',
        [uuidv4(), orderId, item.product_id, item.quantity, item.price]);
      dbRun('UPDATE products SET stock = stock - ? WHERE id = ?', [item.quantity, item.product_id]);
    }

    dbRun('DELETE FROM cart WHERE user_id = ?', [req.user.id]);

    const order = dbGet('SELECT * FROM orders WHERE id = ?', [orderId]);
    res.status(201).json({ success: true, message: 'Order placed successfully', data: order, discount_applied: discount > 0 ? discount : undefined });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── PATCH /api/orders/:id/status ─── Update status (admin)
router.patch('/:id/status', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { status } = req.body;
    if (!VALID_STATUSES.includes(status)) return res.status(400).json({ success: false, message: `Status must be one of: ${VALID_STATUSES.join(', ')}` });

    const order = dbGet('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

    dbRun("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?", [status, req.params.id]);

    // Restore stock if cancelling
    if (status === 'cancelled' && order.status !== 'cancelled') {
      const items = dbAll('SELECT * FROM order_items WHERE order_id = ?', [req.params.id]);
      for (const item of items) {
        dbRun('UPDATE products SET stock = stock + ? WHERE id = ?', [item.quantity, item.product_id]);
      }
    }

    res.json({ success: true, message: `Order status updated to "${status}"`, data: dbGet('SELECT * FROM orders WHERE id = ?', [req.params.id]) });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── PATCH /api/orders/:id/shipping ─── Update shipping address (customer, only if pending)
router.patch('/:id/shipping', authenticate, (req, res) => {
  try {
    const { shipping_address } = req.body;
    if (!shipping_address) return res.status(400).json({ success: false, message: 'shipping_address is required' });

    const order = dbGet('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    if (req.user.role !== 'admin' && order.user_id !== req.user.id) return res.status(403).json({ success: false, message: 'Access denied' });
    if (order.status !== 'pending') return res.status(400).json({ success: false, message: 'Can only update shipping on pending orders' });

    dbRun("UPDATE orders SET shipping_address = ?, updated_at = datetime('now') WHERE id = ?", [shipping_address, req.params.id]);
    res.json({ success: true, message: 'Shipping address updated', data: dbGet('SELECT * FROM orders WHERE id = ?', [req.params.id]) });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── DELETE /api/orders/:id ─── Cancel order (customer, only if pending)
router.delete('/:id', authenticate, (req, res) => {
  try {
    const order = dbGet('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    if (req.user.role !== 'admin' && order.user_id !== req.user.id) return res.status(403).json({ success: false, message: 'Access denied' });
    if (!['pending', 'processing'].includes(order.status)) return res.status(400).json({ success: false, message: `Cannot cancel an order with status "${order.status}"` });

    dbRun("UPDATE orders SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?", [req.params.id]);

    // Restore stock
    const items = dbAll('SELECT * FROM order_items WHERE order_id = ?', [req.params.id]);
    for (const item of items) {
      dbRun('UPDATE products SET stock = stock + ? WHERE id = ?', [item.quantity, item.product_id]);
    }

    res.json({ success: true, message: 'Order cancelled and stock restored' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = router;
