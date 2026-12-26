import mongoose, { Schema, Document } from "mongoose";

export interface IReferral extends Document {
  referrerId: string;
  refereeId: string;
  status: string;
  rewardType: string;
  rewardValue: number;
  createdAt: Date;
}

const ReferralSchema = new Schema<IReferral>(
  {
    referrerId: { type: String, ref: "Profile", required: true },
    refereeId: { type: String, ref: "Profile", required: true },
    status: { type: String, default: "PENDING" },
    rewardType: { type: String, required: true },
    rewardValue: { type: Number, required: true },
  },
  {
    collection: "referrals",
    timestamps: { createdAt: "createdAt", updatedAt: false },
  }
);

export const Referral =
  mongoose.models.Referral || mongoose.model<IReferral>("Referral", ReferralSchema);
