const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate, authorizeAdmin } = require('../middleware/auth');

const router = express.Router();

// ─── GET /api/products/:productId/reviews ─── All reviews for a product
router.get('/products/:productId/reviews', (req, res) => {
  try {
    const { page = 1, limit = 10, rating } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    const product = dbGet('SELECT id, name FROM products WHERE id = ?', [req.params.productId]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    let where = ['r.product_id = ?'];
    let params = [req.params.productId];
    if (rating) { where.push('r.rating = ?'); params.push(parseInt(rating)); }

    const reviews = dbAll(`
      SELECT r.*, u.name AS reviewer_name
      FROM reviews r JOIN users u ON r.user_id = u.id
      WHERE ${where.join(' AND ')}
      ORDER BY r.created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, parseInt(limit), offset]);

    const stats = dbGet('SELECT ROUND(AVG(rating),1) AS avg_rating, COUNT(*) AS total FROM reviews WHERE product_id = ?', [req.params.productId]);
    const breakdown = dbAll('SELECT rating, COUNT(*) AS count FROM reviews WHERE product_id = ? GROUP BY rating ORDER BY rating DESC', [req.params.productId]);

    res.json({ success: true, data: reviews, stats: { ...stats, breakdown }, pagination: { page: parseInt(page), limit: parseInt(limit) } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── POST /api/products/:productId/reviews ─── Submit a review
router.post('/products/:productId/reviews', authenticate, (req, res) => {
  try {
    const { rating, comment } = req.body;
    if (!rating || rating < 1 || rating > 5) return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5' });

    const product = dbGet('SELECT id FROM products WHERE id = ? AND is_active = 1', [req.params.productId]);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const existing = dbGet('SELECT id FROM reviews WHERE user_id = ? AND product_id = ?', [req.user.id, req.params.productId]);
    if (existing) return res.status(409).json({ success: false, message: 'You have already reviewed this product. Use PATCH to update it.' });

    const id = uuidv4();
    dbRun('INSERT INTO reviews (id, user_id, product_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
      [id, req.user.id, req.params.productId, parseInt(rating), comment || null]);

    const review = dbGet('SELECT r.*, u.name AS reviewer_name FROM reviews r JOIN users u ON r.user_id = u.id WHERE r.id = ?', [id]);
    res.status(201).json({ success: true, message: 'Review submitted', data: review });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── PATCH /api/reviews/:id ─── Update own review
router.patch('/reviews/:id', authenticate, (req, res) => {
  try {
    const review = dbGet('SELECT * FROM reviews WHERE id = ?', [req.params.id]);
    if (!review) return res.status(404).json({ success: false, message: 'Review not found' });
    if (review.user_id !== req.user.id) return res.status(403).json({ success: false, message: 'You can only edit your own reviews' });

    const { rating, comment } = req.body;
    if (rating && (rating < 1 || rating > 5)) return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5' });

    dbRun("UPDATE reviews SET rating = ?, comment = ? WHERE id = ?",
      [rating ? parseInt(rating) : review.rating, comment !== undefined ? comment : review.comment, req.params.id]);

    const updated = dbGet('SELECT r.*, u.name AS reviewer_name FROM reviews r JOIN users u ON r.user_id = u.id WHERE r.id = ?', [req.params.id]);
    res.json({ success: true, message: 'Review updated', data: updated });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── DELETE /api/reviews/:id ─── Delete review (own or admin)
router.delete('/reviews/:id', authenticate, (req, res) => {
  try {
    const review = dbGet('SELECT * FROM reviews WHERE id = ?', [req.params.id]);
    if (!review) return res.status(404).json({ success: false, message: 'Review not found' });
    if (req.user.role !== 'admin' && review.user_id !== req.user.id) return res.status(403).json({ success: false, message: 'Access denied' });

    dbRun('DELETE FROM reviews WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Review deleted' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ─── GET /api/reviews/my ─── All reviews by current user
router.get('/reviews/my', authenticate, (req, res) => {
  try {
    const reviews = dbAll(`
      SELECT r.*, p.name AS product_name, p.image_url
      FROM reviews r JOIN products p ON r.product_id = p.id
      WHERE r.user_id = ? ORDER BY r.created_at DESC
    `, [req.user.id]);
    res.json({ success: true, data: reviews });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = router;
