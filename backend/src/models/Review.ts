import mongoose, { Schema, Document } from "mongoose";

export interface IReview extends Document {
  rating: number;
  comment?: string;
  reviewerId: string;
  revieweeId: string;
  createdAt: Date;
}

const ReviewSchema = new Schema<IReview>(
  {
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String },
    reviewerId: { type: String, ref: "Profile", required: true },
    revieweeId: { type: String, ref: "Profile", required: true },
  },
  {
    collection: "reviews",
    timestamps: { createdAt: "createdAt", updatedAt: false },
  }
);

export const Review = mongoose.models.Review || mongoose.model<IReview>("Review", ReviewSchema);
