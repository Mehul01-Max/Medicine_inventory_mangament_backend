import { Router } from 'express';
import Medicine from '../models/Medicine.js';
import User from '../models/User.js';
import { authenticate } from '../lib/authMiddleware.js';
import { sendEmail } from '../lib/email.js';

const router = Router();
router.use(authenticate);

function getStockStatus(med) {
  if (med.stock <= med.threshold * 0.5) return 'critical';
  if (med.stock <= med.threshold) return 'low';
  return 'ok';
}

router.post('/low-stock', async (req, res) => {
  try {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
      return res.status(500).json({ error: 'Email service is not configured on the server.' });
    }

    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const recipientEmail = req.body.recipientEmail || user.email;

    const medicines = await Medicine.find({ userId: req.userId });
    if (medicines.length === 0) {
      return res.status(400).json({ error: 'You have no medicines in your inventory.' });
    }

    const lowStock = medicines.filter((m) => {
      const status = getStockStatus(m);
      return status === 'critical' || status === 'low';
    });

    if (lowStock.length === 0) {
      return res.status(400).json({ error: 'No low-stock items to report. All medicines are above threshold.' });
    }

    const criticalCount = lowStock.filter((m) => getStockStatus(m) === 'critical').length;
    const lowCount = lowStock.filter((m) => getStockStatus(m) === 'low').length;

    const summary = lowStock
      .map((m) => {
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
      `Critical: ${criticalCount} | Low: ${lowCount} | Total medicines: ${medicines.length}`,
      '',
      'Please reorder these items soon to avoid stockouts.',
      '',
      '— StockSmart',
    ].join('\n');

    await sendEmail({ to: recipientEmail, subject, text });

    res.json({ ok: true });
  } catch (err) {
    console.error('Send notification error:', err);
    res.status(500).json({ error: err.message || 'Failed to send email.' });
  }
});

export default router;
