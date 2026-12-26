import mongoose, { Schema, Document, Types } from "mongoose";

export interface ISwapRequest extends Document {
  senderId: string;
  receiverId: string;
  senderItemId?: Types.ObjectId;
  receiverItemId: Types.ObjectId;
  status: string;
  createdAt: Date;
}

const SwapRequestSchema = new Schema<ISwapRequest>(
  {
    senderId: { type: String, ref: "Profile", required: true },
    receiverId: { type: String, ref: "Profile", required: true },
    senderItemId: { type: Schema.Types.ObjectId, ref: "Item" },
    receiverItemId: { type: Schema.Types.ObjectId, ref: "Item", required: true },
    status: { type: String, default: "Pending" },
  },
  {
    collection: "swap_requests",
    timestamps: { createdAt: "createdAt", updatedAt: false },
  }
);

export const SwapRequest =
  mongoose.models.SwapRequest || mongoose.model<ISwapRequest>("SwapRequest", SwapRequestSchema);
