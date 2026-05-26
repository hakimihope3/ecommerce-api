const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticate, authorizeAdmin } = require('../middleware/auth');

const router = express.Router();

// GET /api/categories
router.get('/', (req, res) => {
  try {
    const categories = dbAll(`
      SELECT c.*, COUNT(p.id) as product_count
      FROM categories c
      LEFT JOIN products p ON c.id = p.category_id AND p.is_active = 1
      GROUP BY c.id ORDER BY c.name
    `);
    res.json({ success: true, data: categories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/categories/:id
router.get('/:id', (req, res) => {
  try {
    const category = dbGet('SELECT * FROM categories WHERE id = ?', [req.params.id]);
    if (!category) return res.status(404).json({ success: false, message: 'Category not found' });
    const products = dbAll('SELECT * FROM products WHERE category_id = ? AND is_active = 1', [req.params.id]);
    res.json({ success: true, data: { ...category, products } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/categories (admin)
router.post('/', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ success: false, message: 'Name is required' });
    const id = uuidv4();
    dbRun('INSERT INTO categories (id, name, description) VALUES (?, ?, ?)', [id, name, description || null]);
    const category = dbGet('SELECT * FROM categories WHERE id = ?', [id]);
    res.status(201).json({ success: true, message: 'Category created', data: category });
  } catch (err) {
    if (err.message.includes('UNIQUE')) return res.status(409).json({ success: false, message: 'Category name already exists' });
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT /api/categories/:id (admin)
router.put('/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const { name, description } = req.body;
    const category = dbGet('SELECT * FROM categories WHERE id = ?', [req.params.id]);
    if (!category) return res.status(404).json({ success: false, message: 'Category not found' });
    dbRun('UPDATE categories SET name = ?, description = ? WHERE id = ?', [name || category.name, description !== undefined ? description : category.description, req.params.id]);
    const updated = dbGet('SELECT * FROM categories WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Category updated', data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/categories/:id (admin)
router.delete('/:id', authenticate, authorizeAdmin, (req, res) => {
  try {
    const category = dbGet('SELECT * FROM categories WHERE id = ?', [req.params.id]);
    if (!category) return res.status(404).json({ success: false, message: 'Category not found' });
    dbRun('DELETE FROM categories WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Category deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
