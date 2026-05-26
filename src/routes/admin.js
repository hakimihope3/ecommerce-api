const express = require('express');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate, authorizeAdmin } = require('../middleware/auth');

const router = express.Router();

// ─── GET /api/admin/dashboard ─── Full stats overview
router.get('/dashboard', authenticate, authorizeAdmin, (req, res) => {
  try {
    const stats = {
      users:          dbGet('SELECT COUNT(*) AS total FROM users WHERE role = "customer"'),
      products:       dbGet('SELECT COUNT(*) AS total, SUM(stock) AS total_stock FROM products WHERE is_active = 1'),
      orders:         dbGet('SELECT COUNT(*) AS total, ROUND(SUM(total_amount),2) AS revenue FROM orders'),
      orders_by_status: dbAll('SELECT status, COUNT(*) AS count FROM orders GROUP BY status'),
      recent_orders:  dbAll(`
        SELECT o.id, o.status, o.total_amount, o.created_at, u.name AS customer
        FROM orders o JOIN users u ON o.user_id = u.id
        ORDER BY o.created_at DESC LIMIT 5
      `),
      top_products:   dbAll(`
        SELECT p.name, SUM(oi.quantity) AS total_sold, ROUND(SUM(oi.quantity * oi.unit_price),2) AS revenue
        FROM order_items oi JOIN products p ON oi.product_id = p.id
        GROUP BY p.id ORDER BY total_sold DESC LIMIT 5
      `),
      low_stock:      dbAll('SELECT id, name, stock FROM products WHERE stock <= 5 AND is_active = 1 ORDER BY stock ASC'),
      revenue_trend:  dbAll(`
        SELECT strftime('%Y-%m', created_at) AS month, ROUND(SUM(total_amount),2) AS revenue, COUNT(*) AS orders
        FROM orders WHERE status != 'cancelled'
        GROUP BY month ORDER BY month DESC LIMIT 6
      `)
    };
    res.json({ success: true, data: stats });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── GET /api/admin/users ─── List users
router.get('/users', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { page = 1, limit = 10, role } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (role) { where.push('role = ?'); params.push(role); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const users = dbAll(`SELECT id, name, email, role, created_at FROM users ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    const { total } = dbGet(`SELECT COUNT(*) AS total FROM users ${whereClause}`, params);
    res.json({ success: true, data: users, pagination: { page: parseInt(page), limit: parseInt(limit), total } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── GET /api/admin/users/:id ─── User detail with order history
router.get('/users/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const user = dbGet('SELECT id, name, email, role, created_at FROM users WHERE id = ?', [req.params.id]);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const orders = dbAll('SELECT id, status, total_amount, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC', [req.params.id]);
    const stats = dbGet('SELECT COUNT(*) AS total_orders, ROUND(SUM(total_amount),2) AS total_spent FROM orders WHERE user_id = ?', [req.params.id]);
    res.json({ success: true, data: { ...user, orders, stats } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── PATCH /api/admin/users/:id/role ─── Change user role
router.patch('/users/:id/role', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { role } = req.body;
    if (!['admin', 'customer'].includes(role)) return res.status(400).json({ success: false, message: 'Role must be "admin" or "customer"' });
    const user = dbGet('SELECT id FROM users WHERE id = ?', [req.params.id]);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    dbRun("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?", [role, req.params.id]);
    res.json({ success: true, message: `User role updated to "${role}"` });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── DELETE /api/admin/users/:id ─── Delete user (admin)
router.delete('/users/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const user = dbGet('SELECT id, role FROM users WHERE id = ?', [req.params.id]);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.role === 'admin') return res.status(400).json({ success: false, message: 'Cannot delete an admin account' });
    dbRun('DELETE FROM cart WHERE user_id = ?', [req.params.id]);
    dbRun('DELETE FROM wishlist WHERE user_id = ?', [req.params.id]);
    dbRun('DELETE FROM users WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'User deleted' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = router;
