import mongoose, { Schema, Document } from "mongoose";

export interface IProfile extends Document<string> {
  _id: string;
  username: string;
  fullName?: string;
  avatarUrl?: string;
  updatedAt: Date;
  referralCode?: string;
  referredBy?: string;
  freeBoosts: number;
  creditBalance: number;
  role: string;
  isBanned: boolean;
  isSuspended: boolean;
  trustScore: number;
  isVerified: boolean;
}

const ProfileSchema = new Schema<IProfile>(
  {
    _id: { type: String, required: true },
    username: { type: String, required: true, unique: true },
    fullName: { type: String },
    avatarUrl: { type: String },
    referralCode: { type: String },
    referredBy: { type: String },
    freeBoosts: { type: Number, default: 0 },
    creditBalance: { type: Number, default: 0.0 },
    role: { type: String, default: "USER" },
    isBanned: { type: Boolean, default: false },
    isSuspended: { type: Boolean, default: false },
    trustScore: { type: Number, default: 100 },
    isVerified: { type: Boolean, default: false },
  },
  {
    collection: "profiles",
    timestamps: { createdAt: false, updatedAt: "updatedAt" },
    _id: false,
  }
);

export const Profile = mongoose.models.Profile || mongoose.model<IProfile>("Profile", ProfileSchema);
