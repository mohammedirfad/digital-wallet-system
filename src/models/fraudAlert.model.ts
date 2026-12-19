import { Schema, model } from 'mongoose';

const fraudAlertSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    rule: { type: String, required: true, enum: ['VELOCITY', 'HIGH_VALUE_BURST'] },
    action: { type: String, enum: ['blocked'], default: 'blocked' },
    amountUsd: { type: Number, required: true },
    details: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const FraudAlert = model('FraudAlert', fraudAlertSchema);
