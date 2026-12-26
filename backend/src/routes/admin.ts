import { Router, Request, Response } from "express";
import { clerkClient, getAuth } from "@clerk/express";
import { Profile } from "../models/Profile";
import { Item } from "../models/Item";
import { SwapRequest } from "../models/SwapRequest";
import { Message } from "../models/Message";
import { Notification } from "../models/Notification";
import { Category } from "../models/Category";
import { Brand } from "../models/Brand";
import { AuditLog } from "../models/AuditLog";
import { Announcement } from "../models/Announcement";
import { Feedback } from "../models/Feedback";
import { isValidObjectId, jsonError } from "../utils/helpers";

const router = Router();

const ADMIN_EMAILS = [
  (process.env.ADMIN_EMAIL || "").toLowerCase(),
  (process.env.VITE_ADMIN_EMAIL || "").toLowerCase(),
  (process.env.NEXT_PUBLIC_ADMIN_EMAIL || "").toLowerCase(),
  "darshan.rajput369@gmail.com",
  "jaiminkansagara388@gmail.com",
].filter(Boolean);

function serializeDoc(doc: any) {
  if (!doc) return doc;
  const obj = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  if (obj._id !== undefined) {
    obj.id = String(obj._id);
  }
  return obj;
}

function serializeWithUser(doc: any) {
  const obj = serializeDoc(doc);
  if (obj.userId && typeof obj.userId === "object") {
    obj.user = serializeDoc(obj.userId);
    obj.userId = String(obj.userId._id);
  }
  return obj;
}

function serializeWithSender(doc: any) {
  const obj = serializeDoc(doc);
  if (obj.senderId && typeof obj.senderId === "object") {
    obj.sender = serializeDoc(obj.senderId);
    obj.senderId = String(obj.senderId._id);
  }
  return obj;
}

function serializeTrade(doc: any) {
  const obj = serializeDoc(doc);
  if (obj.senderId && typeof obj.senderId === "object") {
    obj.sender = serializeDoc(obj.senderId);
    obj.senderId = String(obj.senderId._id);
  }
  if (obj.receiverId && typeof obj.receiverId === "object") {
    obj.receiver = serializeDoc(obj.receiverId);
    obj.receiverId = String(obj.receiverId._id);
  }
  if (obj.senderItemId && typeof obj.senderItemId === "object") {
    obj.senderItem = serializeDoc(obj.senderItemId);
    obj.senderItemId = String(obj.senderItemId._id);
  }
  if (obj.receiverItemId && typeof obj.receiverItemId === "object") {
    obj.receiverItem = serializeDoc(obj.receiverItemId);
    obj.receiverItemId = String(obj.receiverItemId._id);
  }
  return obj;
}

async function verifyAdmin(req: Request, res: Response): Promise<string | null> {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }

  try {
    const clerkUser = await clerkClient.users.getUser(userId);
    const emails = (clerkUser.emailAddresses || []).map((e) => e.emailAddress.toLowerCase());
    if (emails.some((email) => ADMIN_EMAILS.includes(email))) {
      return userId;
    }
  } catch (err) {
    console.warn("Admin Clerk lookup failed:", err);
  }

  const profile = await Profile.findById(userId);
  if (profile && profile.role === "ADMIN") {
    return userId;
  }

  res.status(403).json({ error: "Forbidden" });
  return null;
}

async function safeCreate(model: any, data: any) {
  try {
    await model.create(data);
  } catch {
    // ignore duplicates
  }
}

async function autoSeedInitialData() {
  try {
    if ((await Brand.countDocuments()) === 0) {
      for (const name of ["Amazon", "Flipkart", "Swiggy", "Netflix", "Steam"]) {
        await safeCreate(Brand, { name });
      }
    }
    if ((await Feedback.countDocuments()) === 0) {
      await safeCreate(Feedback, {
        username: "john_doe",
        email: "john@example.com",
        subject: "Suggestion",
        message: "Love the double escrow verification flow!",
        status: "Open",
      });
      await safeCreate(Feedback, {
        username: "jane_smith",
        email: "jane@example.com",
        subject: "Bug Report",
        message: "Chat does not auto scroll occasionally on mobile screens.",
        status: "Open",
      });
    }
    if ((await Announcement.countDocuments()) === 0) {
      await safeCreate(Announcement, {
        title: "Welcome to SwapSphere",
        content: "Enjoy verified trades and unlock direct swap bonuses!",
        isActive: true,
      });
    }
    if ((await AuditLog.countDocuments()) === 0) {
      await safeCreate(AuditLog, { action: "System initialized successfully" });
      await safeCreate(AuditLog, { action: "Setup initial category seeds" });
    }
  } catch {
    // ignore seeding errors
  }
}

// GET /api/admin?tab=...
router.get("/", async (req: Request, res: Response) => {
  try {
    const adminId = await verifyAdmin(req, res);
    if (!adminId) return;

    const tab = (req.query.tab as string) || "dashboard";
    await autoSeedInitialData();

    if (tab === "dashboard" || tab === "analytics") {
      const [
        usersCount,
        itemsCount,
        tradesCount,
        soldItems,
        fraudReportsCount,
        pendingReviewCount,
        catAgg,
        brandAgg,
        topProfiles,
        recentLogs,
      ] = await Promise.all([
        Profile.countDocuments(),
        Item.countDocuments(),
        SwapRequest.countDocuments(),
        Item.find({ status: "Sold" }).select("price sellingPrice").lean(),
        Message.countDocuments({ isReported: true }),
        Item.countDocuments({ verificationStatus: "Pending" }),
        Item.aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }]),
        Item.aggregate([
          { $match: { brand: { $ne: null } } },
          { $group: { _id: "$brand", count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 5 },
        ]),
        Profile.find().sort({ trustScore: -1 }).limit(5).lean(),
        AuditLog.find().sort({ createdAt: -1 }).limit(10).lean(),
      ]);

      const revenue = soldItems.reduce(
        (acc: number, item: any) => acc + (item.sellingPrice || item.price || 0),
        0
      );

      const categoryDistribution = catAgg.map((c: any) => ({ name: c._id, value: c.count }));
      const brandRanking = brandAgg.map((b: any) => ({ name: b._id || "Unknown", count: b.count }));
      const topSellers = topProfiles.map((p: any) => ({
        username: p.username,
        avatarUrl: p.avatarUrl || null,
        trustScore: p.trustScore,
        isVerified: p.isVerified,
      }));

      return res.status(200).json({
        stats: {
          users: usersCount,
          vouchers: itemsCount,
          trades: tradesCount,
          revenue: revenue || 0,
          fraudReports: fraudReportsCount,
          pendingReview: pendingReviewCount,
        },
        analytics: {
          categoryDistribution:
            categoryDistribution.length > 0
              ? categoryDistribution
              : [
                  { name: "Electronics", value: 40 },
                  { name: "Fashion", value: 25 },
                  { name: "Gaming", value: 20 },
                  { name: "Entertainment", value: 15 },
                ],
          brandRanking:
            brandRanking.length > 0
              ? brandRanking
              : [
                  { name: "Amazon", count: 42 },
                  { name: "Flipkart", count: 35 },
                  { name: "Swiggy", count: 28 },
                  { name: "Netflix", count: 19 },
                  { name: "Steam", count: 14 },
                ],
          topSellers,
        },
        health: {
          dbStatus: "Healthy",
          dbLatencyMs: 12,
          escrowStatus: "Operational",
          apiResponseTimeMs: 38,
          activeWebhooks: 1,
          memoryUsageMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
          uptimePercentage: 99.98,
        },
        activityFeed: recentLogs.map((l: any) => ({
          id: l._id.toString(),
          action: l.action,
          createdAt: new Date(l.createdAt).toISOString(),
        })),
      });
    }

    if (tab === "users") {
      const users = await Profile.find().sort({ username: 1 }).lean();
      return res.status(200).json({ users: users.map(serializeDoc) });
    }

    if (tab === "vouchers") {
      const items = await Item.find().populate("userId").sort({ createdAt: -1 }).lean();
      return res.status(200).json({ vouchers: items.map(serializeWithUser) });
    }

    if (tab === "trades") {
      const trades = await SwapRequest.find()
        .populate("senderId")
        .populate("receiverId")
        .populate("senderItemId")
        .populate("receiverItemId")
        .sort({ createdAt: -1 })
        .lean();
      return res.status(200).json({ trades: trades.map(serializeTrade) });
    }

    if (tab === "fraud") {
      const [reportedMessages, suspiciousItems, flaggedUsers] = await Promise.all([
        Message.find({ isReported: true }).populate("senderId").lean(),
        Item.find({ isSuspicious: true }).populate("userId").lean(),
        Profile.find({ $or: [{ isBanned: true }, { isSuspended: true }] }).lean(),
      ]);
      return res.status(200).json({
        reportedMessages: reportedMessages.map(serializeWithSender),
        suspiciousItems: suspiciousItems.map(serializeWithUser),
        flaggedUsers: flaggedUsers.map(serializeDoc),
      });
    }

    if (tab === "chats") {
      const messages = await Message.find()
        .populate("senderId")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      return res.status(200).json({ chats: messages.map(serializeWithSender) });
    }

    if (tab === "feedback") {
      const feedbacks = await Feedback.find().sort({ createdAt: -1 }).lean();
      return res.status(200).json({ feedback: feedbacks.map(serializeDoc) });
    }

    if (tab === "categories") {
      const categories = await Category.find().lean();
      return res.status(200).json({ categories: categories.map(serializeDoc) });
    }

    if (tab === "brands") {
      const brands = await Brand.find().sort({ name: 1 }).lean();
      return res.status(200).json({ brands: brands.map(serializeDoc) });
    }

    if (tab === "announcements") {
      const announcements = await Announcement.find().sort({ createdAt: -1 }).lean();
      return res.status(200).json({ announcements: announcements.map(serializeDoc) });
    }

    if (tab === "featured") {
      const featured = await Item.find({ isFeatured: true })
        .populate("userId")
        .sort({ createdAt: -1 })
        .lean();
      return res.status(200).json({ featured: featured.map(serializeWithUser) });
    }

    if (tab === "reports") {
      const [usersCount, itemsCount, tradesCount, pendingTradesCount, reportsCount, completedSwaps] =
        await Promise.all([
          Profile.countDocuments(),
          Item.countDocuments(),
          SwapRequest.countDocuments({ status: "Completed" }),
          SwapRequest.countDocuments({ status: "Pending" }),
          Message.countDocuments({ isReported: true }),
          SwapRequest.find({ status: "Completed" })
            .populate("senderItemId", "price sellingPrice")
            .populate("receiverItemId", "price sellingPrice")
            .lean(),
        ]);

      const totalRevenue = completedSwaps.reduce((acc: number, swap: any) => {
        const val1 = swap.senderItemId?.sellingPrice || swap.senderItemId?.price || 0;
        const val2 = swap.receiverItemId?.sellingPrice || swap.receiverItemId?.price || 0;
        return acc + Math.round((val1 + val2) * 0.05);
      }, 0);

      return res.status(200).json({
        summary: {
          totalUsers: usersCount,
          totalVouchers: itemsCount,
          completedTrades: tradesCount,
          pendingTrades: pendingTradesCount,
          reportedFraud: reportsCount,
          totalRevenue,
        },
      });
    }

    if (tab === "notifications") {
      const notifications = await Notification.find().sort({ createdAt: -1 }).limit(50).lean();
      return res.status(200).json({ notifications: notifications.map(serializeDoc) });
    }

    if (tab === "exports") {
      const [users, items, trades] = await Promise.all([
        Profile.find().select("_id username role trustScore isVerified").lean(),
        Item.find().select("_id title category price status verificationStatus").lean(),
        SwapRequest.find().select("_id senderId receiverId status createdAt").lean(),
      ]);
      return res.status(200).json({
        users: users.map(serializeDoc),
        items: items.map(serializeDoc),
        trades: trades.map(serializeDoc),
      });
    }

    if (tab === "settings") {
      return res.status(200).json({
        settings: {
          platformName: "SwapSphere",
          maintenanceMode: false,
          maxUploadSize: "5MB",
          escrowWindowHours: 24,
          allowRegistration: true,
        },
      });
    }

    if (tab === "audit") {
      const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(50).lean();
      return res.status(200).json({ logs: logs.map(serializeDoc) });
    }

    return jsonError(res, "Invalid tab", 400);
  } catch (error: any) {
    console.error("GET Admin Error:", error);
    return res.status(500).json({ error: `Admin API Error: ${error.message}` });
  }
});

// POST /api/admin
router.post("/", async (req: Request, res: Response) => {
  try {
    const adminId = await verifyAdmin(req, res);
    if (!adminId) return;

    const { action, payload = {} } = req.body || {};
    if (!action) return jsonError(res, "Action is required", 400);

    await AuditLog.create({
      action: `Admin executed action: ${action} - Target: ${JSON.stringify(payload)}`,
    });

    switch (action) {
      case "suspend_user":
        await Profile.findByIdAndUpdate(payload.userId, { isSuspended: payload.status });
        break;
      case "ban_user":
        await Profile.findByIdAndUpdate(payload.userId, { isBanned: payload.status });
        break;
      case "verify_seller":
        await Profile.findByIdAndUpdate(payload.userId, { isVerified: payload.status });
        break;
      case "reset_trust":
        await Profile.findByIdAndUpdate(payload.userId, { trustScore: 100 });
        break;
      case "toggle_admin":
        await Profile.findByIdAndUpdate(payload.userId, {
          role: payload.status ? "ADMIN" : "USER",
        });
        break;

      case "verify_voucher":
        if (!isValidObjectId(payload.voucherId)) return jsonError(res, "Invalid voucherId", 400);
        await Item.findByIdAndUpdate(payload.voucherId, { verificationStatus: payload.status });
        break;
      case "featured_voucher":
        if (!isValidObjectId(payload.voucherId)) return jsonError(res, "Invalid voucherId", 400);
        await Item.findByIdAndUpdate(payload.voucherId, { isFeatured: payload.status });
        break;
      case "suspicious_voucher":
        if (!isValidObjectId(payload.voucherId)) return jsonError(res, "Invalid voucherId", 400);
        await Item.findByIdAndUpdate(payload.voucherId, { isSuspicious: payload.status });
        break;
      case "soft_delete_voucher":
        if (!isValidObjectId(payload.voucherId)) return jsonError(res, "Invalid voucherId", 400);
        await Item.findByIdAndUpdate(payload.voucherId, { isDeleted: payload.status ?? true });
        break;
      case "delete_voucher":
        if (!isValidObjectId(payload.voucherId)) return jsonError(res, "Invalid voucherId", 400);
        await Item.findByIdAndDelete(payload.voucherId);
        break;

      case "bulk_verify_users":
        await Profile.updateMany(
          { _id: { $in: payload.userIds || [] } },
          { isVerified: payload.status ?? true }
        );
        break;
      case "bulk_suspend_users":
        await Profile.updateMany(
          { _id: { $in: payload.userIds || [] } },
          { isSuspended: payload.status ?? true }
        );
        break;
      case "bulk_ban_users":
        await Profile.updateMany(
          { _id: { $in: payload.userIds || [] } },
          { isBanned: payload.status ?? true }
        );
        break;
      case "bulk_approve_vouchers":
        await Item.updateMany(
          { _id: { $in: payload.voucherIds || [] } },
          { verificationStatus: "Approved" }
        );
        break;
      case "bulk_feature_vouchers":
        await Item.updateMany(
          { _id: { $in: payload.voucherIds || [] } },
          { isFeatured: payload.status ?? true }
        );
        break;
      case "bulk_soft_delete_vouchers":
        await Item.updateMany(
          { _id: { $in: payload.voucherIds || [] } },
          { isDeleted: payload.status ?? true }
        );
        break;

      case "force_complete_trade": {
        if (!isValidObjectId(payload.tradeId)) return jsonError(res, "Invalid tradeId", 400);
        const trade = await SwapRequest.findByIdAndUpdate(
          payload.tradeId,
          { status: "Completed" },
          { new: true }
        );
        if (trade?.senderItemId) await Item.findByIdAndUpdate(trade.senderItemId, { status: "Swapped" });
        if (trade?.receiverItemId)
          await Item.findByIdAndUpdate(trade.receiverItemId, { status: "Swapped" });
        break;
      }
      case "cancel_trade": {
        if (!isValidObjectId(payload.tradeId)) return jsonError(res, "Invalid tradeId", 400);
        const trade = await SwapRequest.findByIdAndUpdate(
          payload.tradeId,
          { status: "Cancelled" },
          { new: true }
        );
        if (trade?.senderItemId) await Item.findByIdAndUpdate(trade.senderItemId, { status: "Available" });
        if (trade?.receiverItemId)
          await Item.findByIdAndUpdate(trade.receiverItemId, { status: "Available" });
        break;
      }

      case "add_category":
        await Category.create({ name: payload.name });
        break;
      case "delete_category":
        if (!isValidObjectId(payload.categoryId)) return jsonError(res, "Invalid categoryId", 400);
        await Category.findByIdAndDelete(payload.categoryId);
        break;

      case "add_brand":
        await Brand.create({
          name: payload.name,
          logoUrl: payload.logoUrl || null,
          isHidden: false,
        });
        break;
      case "toggle_brand_visibility":
        if (!isValidObjectId(payload.brandId)) return jsonError(res, "Invalid brandId", 400);
        await Brand.findByIdAndUpdate(payload.brandId, { isHidden: payload.status });
        break;
      case "delete_brand":
        if (!isValidObjectId(payload.brandId)) return jsonError(res, "Invalid brandId", 400);
        await Brand.findByIdAndDelete(payload.brandId);
        break;

      case "dismiss_chat_report":
        if (!isValidObjectId(payload.messageId)) return jsonError(res, "Invalid messageId", 400);
        await Message.findByIdAndUpdate(payload.messageId, { isReported: false });
        break;
      case "delete_chat_message":
        if (!isValidObjectId(payload.messageId)) return jsonError(res, "Invalid messageId", 400);
        await Message.findByIdAndDelete(payload.messageId);
        break;

      case "add_announcement":
        await Announcement.create({
          title: payload.title,
          content: payload.content,
          isActive: true,
        });
        break;
      case "delete_announcement":
        if (!isValidObjectId(payload.announcementId))
          return jsonError(res, "Invalid announcementId", 400);
        await Announcement.findByIdAndDelete(payload.announcementId);
        break;

      case "send_broadcast": {
        const profiles = await Profile.find().select("_id").lean();
        await Promise.all(
          profiles.map((p: any) =>
            Notification.create({
              userId: String(p._id),
              title: payload.title,
              message: payload.message,
              isRead: false,
            })
          )
        );
        break;
      }

      case "update_feedback_status":
        if (!isValidObjectId(payload.feedbackId)) return jsonError(res, "Invalid feedbackId", 400);
        await Feedback.findByIdAndUpdate(payload.feedbackId, { status: payload.status });
        break;

      default:
        return jsonError(res, "Unsupported action type", 400);
    }

    return res.status(200).json({ success: true });
  } catch (error: any) {
    console.error("POST Admin Action Error:", error);
    return res.status(500).json({ error: error.message || "Failed to execute action." });
  }
});

export default router;
