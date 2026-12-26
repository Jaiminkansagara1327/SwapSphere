import "dotenv/config";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import { clerkMiddleware } from "@clerk/express";
import { connectDB } from "./config/db";

// Ensure all Mongoose models are registered before routes execute
import "./models/Profile";
import "./models/Item";
import "./models/SwapRequest";
import "./models/Message";
import "./models/EscrowDeposit";
import "./models/Review";
import "./models/Notification";
import "./models/Category";
import "./models/Brand";
import "./models/AuditLog";
import "./models/Announcement";
import "./models/Feedback";
import "./models/Referral";

import itemsRouter from "./routes/items";
import swapsRouter from "./routes/swaps";
import escrowRouter from "./routes/escrow";
import messagesRouter from "./routes/messages";
import notificationsRouter from "./routes/notifications";
import reviewsRouter from "./routes/reviews";
import uploadRouter from "./routes/upload";
import webhooksRouter from "./routes/webhooks";
import adminRouter from "./routes/admin";

const app = express();
const PORT = Number(process.env.PORT) || 5001;

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    credentials: true,
  })
);
app.use(express.json({ limit: "10mb" }));
app.use(
  clerkMiddleware({
    publishableKey:
      process.env.CLERK_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    secretKey: process.env.CLERK_SECRET_KEY,
  })
);

app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok", stack: "MERN (Express + Mongoose + React + Node)" });
});

app.use("/api/items", itemsRouter);
app.use("/api/swaps", swapsRouter);
app.use("/api/escrow", escrowRouter);
app.use("/api/messages", messagesRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/upload", uploadRouter);
app.use("/api/webhooks", webhooksRouter);
app.use("/api/admin", adminRouter);

// Global JSON error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("Unhandled Express error:", err);
  res.status(500).json({ error: err.message || "Internal server error" });
});

connectDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`SwapSphere Express server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Failed to connect to MongoDB:", err);
    process.exit(1);
  });
