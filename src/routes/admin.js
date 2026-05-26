const express = require('express');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate, authorizeAdmin } = require('../middleware/auth');

const router = express.Router();

// GET /api/admin/dashboard
router.get('/dashboard', authenticate, authorizeAdmin, (req, res) => {
  try {
    const stats = {
      users: dbGet('SELECT COUNT(*) as total FROM users WHERE role = "customer"'),
      products: dbGet('SELECT COUNT(*) as total FROM products WHERE is_active = 1'),
      orders: dbGet('SELECT COUNT(*) as total, SUM(total_amount) as revenue FROM orders'),
      pending_orders: dbGet('SELECT COUNT(*) as total FROM orders WHERE status = "pending"'),
      recent_orders: dbAll(`
        SELECT o.id, o.status, o.total_amount, o.created_at, u.name as customer
        FROM orders o JOIN users u ON o.user_id = u.id
        ORDER BY o.created_at DESC LIMIT 5
      `),
      top_products: dbAll(`
        SELECT p.name, SUM(oi.quantity) as total_sold
        FROM order_items oi JOIN products p ON oi.product_id = p.id
        GROUP BY p.id ORDER BY total_sold DESC LIMIT 5
      `)
    };
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/admin/users
router.get('/users', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { page = 1, limit = 10 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const users = dbAll('SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC LIMIT ? OFFSET ?', [parseInt(limit), offset]);
    const total = dbGet('SELECT COUNT(*) as total FROM users').total;
    res.json({ success: true, data: users, pagination: { page: parseInt(page), limit: parseInt(limit), total } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/admin/users/:id/role
router.patch('/users/:id/role', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { role } = req.body;
    if (!['admin', 'customer'].includes(role)) return res.status(400).json({ success: false, message: 'Role must be admin or customer' });
    const user = dbGet('SELECT id FROM users WHERE id = ?', [req.params.id]);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    dbRun("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?", [role, req.params.id]);
    res.json({ success: true, message: 'User role updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
