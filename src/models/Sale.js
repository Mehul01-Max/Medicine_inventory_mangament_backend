import mongoose from 'mongoose';

const saleSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  qty: { type: Number, required: true },
  date: { type: Number, required: true },
}, { timestamps: true });

export default mongoose.models.Sale || mongoose.model('Sale', saleSchema);
