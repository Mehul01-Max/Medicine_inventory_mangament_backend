import { Router } from 'express';
import Sale from '../models/Sale.js';
import Medicine from '../models/Medicine.js';
import User from '../models/User.js';
import { authenticate } from '../lib/authMiddleware.js';
import { sendEmail } from '../lib/email.js';

const router = Router();
router.use(authenticate);

function serialize(s) {
  return {
    id: String(s._id),
    medicineId: String(s.medicineId),
    qty: s.qty,
    date: s.date,
  };
}

function getStockStatus(med) {
  if (med.stock <= med.threshold * 0.5) return 'critical';
  if (med.stock <= med.threshold) return 'low';
  return 'ok';
}

async function checkAndNotify(userId, affectedMedicines) {
  try {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return;

    const alertMeds = affectedMedicines.filter(m => {
      const status = getStockStatus(m);
      return status === 'critical' || status === 'low';
    });

    if (alertMeds.length === 0) return;

    const user = await User.findById(userId);
    if (!user?.email) return;

    const criticalCount = alertMeds.filter(m => getStockStatus(m) === 'critical').length;
    const lowCount = alertMeds.filter(m => getStockStatus(m) === 'low').length;

    const summary = alertMeds
      .map(m => {
        const status = getStockStatus(m);
        const emoji = status === 'critical' ? '🔴' : '🟡';
        return `${emoji} ${m.name} — ${m.stock} ${m.unit || 'units'} left (threshold: ${m.threshold})`;
      })
      .join('\n');

    const subject = `⚠️ StockSmart Alert: ${criticalCount + lowCount} medicine(s) running low`;
    const text = [
      'StockSmart Low-Stock Report',
      '─'.repeat(35),
      '',
      summary,
      '',
      '─'.repeat(35),
      `Critical: ${criticalCount} | Low: ${lowCount}`,
      '',
      'Please reorder these items soon to avoid stockouts.',
      '',
      '— StockSmart',
    ].join('\n');

    await sendEmail({ to: user.email, subject, text });
  } catch (err) {
    console.error('Auto-notification error:', err.message);
  }
}

router.get('/', async (req, res) => {
  try {
    const sales = await Sale.find({ userId: req.userId }).sort({ date: -1 });
    res.json(sales.map(serialize));
  } catch (err) {
    console.error('Get sales error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { medicineId, qty } = req.body;
    if (!medicineId || !qty || qty < 1) {
      return res.status(400).json({ error: 'Medicine ID and quantity are required.' });
    }

    const medicine = await Medicine.findOne({ _id: medicineId, userId: req.userId });
    if (!medicine) {
      return res.status(404).json({ error: 'Medicine not found' });
    }

    const oldStatus = getStockStatus(medicine);

    const sale = await Sale.create({
      userId: req.userId,
      medicineId,
      qty,
      date: Date.now(),
    });

    medicine.stock = Math.max(0, medicine.stock - qty);
    medicine.ordered = false;
    await medicine.save();

    const newStatus = getStockStatus(medicine);
    if (oldStatus === 'ok' && newStatus !== 'ok') {
      checkAndNotify(req.userId, [medicine]);
    }

    res.status(201).json(serialize(sale));
  } catch (err) {
    console.error('Record sale error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/batch', async (req, res) => {
  try {
    const { sales, skipStockUpdate } = req.body;
    if (!Array.isArray(sales) || sales.length === 0) {
      return res.status(400).json({ error: 'Provide an array of sales.' });
    }

    const docs = sales.map((s) => ({
      userId: req.userId,
      medicineId: s.medicineId,
      qty: s.qty,
      date: s.date || Date.now(),
    }));

    const created = await Sale.insertMany(docs);

    if (!skipStockUpdate) {
      const stockUpdates = {};
      for (const s of sales) {
        stockUpdates[s.medicineId] = (stockUpdates[s.medicineId] || 0) + s.qty;
      }

      const affectedMeds = [];
      for (const [medId, totalQty] of Object.entries(stockUpdates)) {
        const med = await Medicine.findOne({ _id: medId, userId: req.userId });
        if (med) {
          const oldStatus = getStockStatus(med);
          med.stock = Math.max(0, med.stock - totalQty);
          med.ordered = false;
          await med.save();
          const newStatus = getStockStatus(med);
          if (oldStatus === 'ok' && newStatus !== 'ok') {
            affectedMeds.push(med);
          }
        }
      }

      if (affectedMeds.length > 0) {
        checkAndNotify(req.userId, affectedMeds);
      }
    }

    res.status(201).json(created.map(serialize));
  } catch (err) {
    console.error('Batch sales error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
