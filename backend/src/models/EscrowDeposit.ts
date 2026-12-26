import mongoose, { Schema, Document, Types } from "mongoose";

export interface IEscrowDeposit extends Document {
  swapRequestId: Types.ObjectId;
  depositorId: string;
  itemId: Types.ObjectId;
  couponCode: string;
  couponExpiry?: Date;
  verificationStatus: string;
  depositedAt: Date;
}

const EscrowDepositSchema = new Schema<IEscrowDeposit>(
  {
    swapRequestId: { type: Schema.Types.ObjectId, ref: "SwapRequest", required: true },
    depositorId: { type: String, ref: "Profile", required: true },
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true },
    couponCode: { type: String, required: true },
    couponExpiry: { type: Date },
    verificationStatus: { type: String, default: "pending" },
  },
  {
    collection: "escrow_deposits",
    timestamps: { createdAt: "depositedAt", updatedAt: false },
  }
);

EscrowDepositSchema.index({ swapRequestId: 1, depositorId: 1 }, { unique: true });

export const EscrowDeposit =
  mongoose.models.EscrowDeposit ||
  mongoose.model<IEscrowDeposit>("EscrowDeposit", EscrowDepositSchema);
