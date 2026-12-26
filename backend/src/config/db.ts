import mongoose from "mongoose";

export async function connectDB(): Promise<void> {
  const uri = process.env.DATABASE_URL || process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("DATABASE_URL or MONGODB_URI environment variable is required");
  }
  await mongoose.connect(uri);
  console.log("MongoDB connected via Mongoose");
}
