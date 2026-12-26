import mongoose, { Schema, Document, Types } from "mongoose";

export interface IMessage extends Document {
  swapRequestId: Types.ObjectId;
  senderId: string;
  content: string;
  createdAt: Date;
  isReported: boolean;
}

const MessageSchema = new Schema<IMessage>(
  {
    swapRequestId: { type: Schema.Types.ObjectId, ref: "SwapRequest", required: true },
    senderId: { type: String, ref: "Profile", required: true },
    content: { type: String, required: true },
    isReported: { type: Boolean, default: false },
  },
  {
    collection: "messages",
    timestamps: { createdAt: "createdAt", updatedAt: false },
  }
);

export const Message = mongoose.models.Message || mongoose.model<IMessage>("Message", MessageSchema);
