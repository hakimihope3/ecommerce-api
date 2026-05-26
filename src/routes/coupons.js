const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate, authorizeAdmin } = require('../middleware/auth');

const router = express.Router();

// ─── GET /api/coupons ─── List all coupons (admin)
router.get('/', authenticate, authorizeAdmin, (req, res) => {
  try {
    const coupons = dbAll('SELECT * FROM coupons ORDER BY created_at DESC');
    res.json({ success: true, data: coupons });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── GET /api/coupons/validate/:code ─── Validate a coupon (customer)
router.get('/validate/:code', authenticate, (req, res) => {
  try {
    const coupon = dbGet(`
      SELECT id, code, discount_type, discount_value, min_order_amount
      FROM coupons WHERE code = ? AND is_active = 1
      AND (expires_at IS NULL OR expires_at > datetime('now'))
      AND (max_uses IS NULL OR used_count < max_uses)
    `, [req.params.code.toUpperCase()]);

    if (!coupon) return res.status(404).json({ success: false, message: 'Coupon is invalid or expired' });
    res.json({ success: true, message: 'Coupon is valid', data: coupon });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── POST /api/coupons ─── Create coupon (admin)
router.post('/', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { code, discount_type, discount_value, min_order_amount, max_uses, expires_at } = req.body;
    if (!code || !discount_type || discount_value === undefined) return res.status(400).json({ success: false, message: 'code, discount_type, and discount_value are required' });
    if (!['percentage', 'fixed'].includes(discount_type)) return res.status(400).json({ success: false, message: 'discount_type must be "percentage" or "fixed"' });
    if (discount_type === 'percentage' && (discount_value < 1 || discount_value > 100)) return res.status(400).json({ success: false, message: 'Percentage discount must be between 1-100' });

    const id = uuidv4();
    dbRun('INSERT INTO coupons (id, code, discount_type, discount_value, min_order_amount, max_uses, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, code.toUpperCase(), discount_type, parseFloat(discount_value), parseFloat(min_order_amount) || 0, max_uses ? parseInt(max_uses) : null, expires_at || null]);

    res.status(201).json({ success: true, message: 'Coupon created', data: dbGet('SELECT * FROM coupons WHERE id = ?', [id]) });
  } catch (err) {
    if (err.message.includes('UNIQUE')) return res.status(409).json({ success: false, message: 'Coupon code already exists' });
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── PATCH /api/coupons/:id ─── Update coupon (admin)
router.patch('/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const coupon = dbGet('SELECT * FROM coupons WHERE id = ?', [req.params.id]);
    if (!coupon) return res.status(404).json({ success: false, message: 'Coupon not found' });

    const fields = [], values = [];
    const allowed = ['discount_value', 'min_order_amount', 'max_uses', 'is_active', 'expires_at'];
    for (const key of allowed) {
      if (req.body[key] !== undefined) { fields.push(`${key} = ?`); values.push(req.body[key]); }
    }
    if (!fields.length) return res.status(400).json({ success: false, message: 'No valid fields to update' });

    dbRun(`UPDATE coupons SET ${fields.join(', ')} WHERE id = ?`, [...values, req.params.id]);
    res.json({ success: true, message: 'Coupon updated', data: dbGet('SELECT * FROM coupons WHERE id = ?', [req.params.id]) });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── DELETE /api/coupons/:id ─── Delete coupon (admin)
router.delete('/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const coupon = dbGet('SELECT id FROM coupons WHERE id = ?', [req.params.id]);
    if (!coupon) return res.status(404).json({ success: false, message: 'Coupon not found' });
    dbRun('DELETE FROM coupons WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Coupon deleted' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = router;
