const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// GET /api/products/:productId/reviews
router.get('/products/:productId/reviews', (req, res) => {
  try {
    const product = dbGet('SELECT id FROM products WHERE id = ?', [req.params.productId]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const reviews = dbAll(`
      SELECT r.*, u.name as reviewer_name
      FROM reviews r JOIN users u ON r.user_id = u.id
      WHERE r.product_id = ?
      ORDER BY r.created_at DESC
    `, [req.params.productId]);

    const stats = dbGet('SELECT AVG(rating) as avg_rating, COUNT(*) as total FROM reviews WHERE product_id = ?', [req.params.productId]);
    res.json({ success: true, data: reviews, stats });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/products/:productId/reviews
router.post('/products/:productId/reviews', authenticate, (req, res) => {
  try {
    const { rating, comment } = req.body;
    if (!rating || rating < 1 || rating > 5) return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5' });

    const product = dbGet('SELECT id FROM products WHERE id = ? AND is_active = 1', [req.params.productId]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const existing = dbGet('SELECT id FROM reviews WHERE user_id = ? AND product_id = ?', [req.user.id, req.params.productId]);
    if (existing) return res.status(409).json({ success: false, message: 'You have already reviewed this product' });

    const id = uuidv4();
    dbRun(
      'INSERT INTO reviews (id, user_id, product_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
      [id, req.user.id, req.params.productId, parseInt(rating), comment || null]
    );

    const review = dbGet('SELECT r.*, u.name as reviewer_name FROM reviews r JOIN users u ON r.user_id = u.id WHERE r.id = ?', [id]);
    res.status(201).json({ success: true, message: 'Review submitted', data: review });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/reviews/:id (own review or admin)
router.delete('/reviews/:id', authenticate, (req, res) => {
  try {
    const review = dbGet('SELECT * FROM reviews WHERE id = ?', [req.params.id]);
    if (!review) return res.status(404).json({ success: false, message: 'Review not found' });
    if (req.user.role !== 'admin' && review.user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }
    dbRun('DELETE FROM reviews WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Review deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
