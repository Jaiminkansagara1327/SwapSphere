import mongoose, { Schema, Document, Types } from "mongoose";

export interface IItem extends Document {
  userId: string;
  title: string;
  description: string;
  category: string;
  condition: string;
  imageUrl?: string;
  preferredTrade?: string;
  couponCode?: string;
  couponExpiry?: Date;
  isCoupon: boolean;
  price?: number;
  status: string;
  isFeatured: boolean;
  isSuspicious: boolean;
  isDeleted: boolean;
  verificationStatus: string;
  createdAt: Date;
  listingType: string;
  sellingPrice?: number;
  brand?: string;
  voucherValue?: number;
  categoryId?: Types.ObjectId;
  boostedUntil?: Date;
}

const ItemSchema = new Schema<IItem>(
  {
    userId: { type: String, ref: "Profile", required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    category: { type: String, required: true },
    condition: { type: String, required: true },
    imageUrl: { type: String },
    preferredTrade: { type: String },
    couponCode: { type: String },
    couponExpiry: { type: Date },
    isCoupon: { type: Boolean, default: false },
    price: { type: Number },
    status: { type: String, default: "Available" },
    isFeatured: { type: Boolean, default: false },
    isSuspicious: { type: Boolean, default: false },
    isDeleted: { type: Boolean, default: false },
    verificationStatus: { type: String, default: "Approved" },
    listingType: { type: String, default: "SWAP_ONLY" },
    sellingPrice: { type: Number },
    brand: { type: String },
    voucherValue: { type: Number },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category" },
    boostedUntil: { type: Date },
  },
  {
    collection: "items",
    timestamps: { createdAt: "createdAt", updatedAt: false },
  }
);

export const Item = mongoose.models.Item || mongoose.model<IItem>("Item", ItemSchema);
