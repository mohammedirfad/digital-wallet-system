import { Schema, model } from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../config/currencies';

const walletSchema = new Schema(
  {
    // unique => exactly one wallet per user
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    walletNumber: { type: String, required: true, unique: true },
    currency: { type: String, enum: SUPPORTED_CURRENCIES, required: true, default: 'USD' },
    /** Integer minor units (cents). Never negative. */
    balance: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Balance cannot be negative'],
      validate: { validator: Number.isInteger, message: 'Balance must be an integer (minor units)' },
    },
    status: { type: String, enum: ['active', 'frozen'], default: 'active' },
  },
  { timestamps: true },
);

export const Wallet = model('Wallet', walletSchema);
