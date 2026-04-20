import { Router } from 'express';
import Medicine from '../models/Medicine.js';
import Sale from '../models/Sale.js';
import { authenticate } from '../lib/authMiddleware.js';

const router = Router();
router.use(authenticate);

function serialize(m) {
  return {
    id: String(m._id),
    name: m.name,
    stock: m.stock,
    threshold: m.threshold,
    unit: m.unit || undefined,
    ordered: m.ordered,
    orderedAt: m.orderedAt,
    createdAt: m.createdAt?.getTime?.() ?? Date.now(),
  };
}

router.get('/', async (req, res) => {
  try {
    const medicines = await Medicine.find({ userId: req.userId }).sort({ createdAt: -1 });
    res.json(medicines.map(serialize));
  } catch (err) {
    console.error('Get medicines error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { name, stock, threshold, unit } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Medicine name is required.' });
    }

    const medicine = await Medicine.create({
      userId: req.userId,
      name: name.trim(),
      stock: Math.max(0, stock ?? 0),
      threshold: threshold ?? 10,
      unit: unit || '',
    });

    res.status(201).json(serialize(medicine));
  } catch (err) {
    console.error('Add medicine error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/batch', async (req, res) => {
  try {
    const { medicines } = req.body;
    if (!Array.isArray(medicines) || medicines.length === 0) {
      return res.status(400).json({ error: 'Provide an array of medicines.' });
    }

    const names = medicines.map(m => m.name?.trim()).filter(Boolean);
    const existing = await Medicine.find({
      userId: req.userId,
      name: { $in: names },
    });
    const existingNames = new Set(existing.map(m => m.name));

    const newMedicines = medicines.filter(m => !existingNames.has(m.name?.trim()));
    if (newMedicines.length === 0) {
      return res.json(existing.map(serialize));
    }

    const docs = newMedicines.map((m) => ({
      userId: req.userId,
      name: m.name?.trim(),
      stock: Math.max(0, m.stock ?? 0),
      threshold: m.threshold ?? 10,
      unit: m.unit || '',
    }));

    const created = await Medicine.insertMany(docs);
    res.status(201).json([...existing, ...created].map(serialize));
  } catch (err) {
    console.error('Batch add error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const patch = { ...req.body };
    if (typeof patch.stock === 'number') {
      patch.stock = Math.max(0, patch.stock);
    }

    const medicine = await Medicine.findOneAndUpdate(
      { _id: req.params.id, userId: req.userId },
      { $set: patch },
      { new: true }
    );
    if (!medicine) {
      return res.status(404).json({ error: 'Medicine not found' });
    }
    res.json(serialize(medicine));
  } catch (err) {
    console.error('Update medicine error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/all', async (req, res) => {
  try {
    await Medicine.deleteMany({ userId: req.userId });
    await Sale.deleteMany({ userId: req.userId });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete all error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const medicine = await Medicine.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!medicine) {
      return res.status(404).json({ error: 'Medicine not found' });
    }
    await Sale.deleteMany({ medicineId: req.params.id, userId: req.userId });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete medicine error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
