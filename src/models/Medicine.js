import mongoose from 'mongoose';

const medicineSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true },
  stock: { type: Number, required: true, default: 0 },
  threshold: { type: Number, required: true, default: 10 },
  unit: { type: String, default: '' },
  ordered: { type: Boolean, default: false },
  orderedAt: { type: Number, default: null },
}, { timestamps: true });

export default mongoose.models.Medicine || mongoose.model('Medicine', medicineSchema);
