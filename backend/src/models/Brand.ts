import mongoose, { Schema, Document } from "mongoose";

export interface IBrand extends Document {
  name: string;
  logoUrl?: string;
  isHidden: boolean;
  createdAt: Date;
}

const BrandSchema = new Schema<IBrand>(
  {
    name: { type: String, required: true, unique: true },
    logoUrl: { type: String },
    isHidden: { type: Boolean, default: false },
  },
  {
    collection: "brands",
    timestamps: { createdAt: "createdAt", updatedAt: false },
  }
);

export const Brand = mongoose.models.Brand || mongoose.model<IBrand>("Brand", BrandSchema);
