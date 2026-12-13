import mongoose from 'mongoose';

export const REPORT_REASONS = ['spam', 'fraud', 'offensive', 'illegal', 'misleading', 'wrong_location', 'other'];
export const REPORT_STATUSES = ['pending', 'reviewed', 'resolved', 'rejected'];

const reportSchema = new mongoose.Schema(
  {
    advertisement: { type: mongoose.Schema.Types.ObjectId, ref: 'Advertisement', required: true },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    description: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: REPORT_STATUSES, default: 'pending' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    resolutionNote: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

// Один пользователь — одна жалоба на объявление
reportSchema.index({ advertisement: 1, reportedBy: 1 }, { unique: true });
reportSchema.index({ status: 1, createdAt: -1 });

const Report = mongoose.model('Report', reportSchema);
export default Report;
