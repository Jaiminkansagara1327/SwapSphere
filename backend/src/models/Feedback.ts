import mongoose, { Schema, Document } from "mongoose";

export interface IFeedback extends Document {
  username: string;
  email: string;
  subject: string;
  message: string;
  status: string;
  createdAt: Date;
}

const FeedbackSchema = new Schema<IFeedback>(
  {
    username: { type: String, required: true },
    email: { type: String, required: true },
    subject: { type: String, required: true },
    message: { type: String, required: true },
    status: { type: String, default: "Open" },
  },
  {
    collection: "feedbacks",
    timestamps: { createdAt: "createdAt", updatedAt: false },
  }
);

export const Feedback =
  mongoose.models.Feedback || mongoose.model<IFeedback>("Feedback", FeedbackSchema);
