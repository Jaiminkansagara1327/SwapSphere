import { Router, Request, Response } from "express";
import { getAuth } from "@clerk/express";
import { Notification } from "../models/Notification";
import { isValidObjectId, jsonError } from "../utils/helpers";

const router = Router();

// GET /api/notifications
router.get("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const notifications = await Notification.find({ userId })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    const unreadCount = notifications.filter((n: any) => !n.isRead).length;

    return res.status(200).json({
      notifications: notifications.map((n: any) => ({
        id: n._id.toString(),
        title: n.title,
        message: n.message,
        isRead: Boolean(n.isRead),
        createdAt: new Date(n.createdAt).toISOString(),
      })),
      unreadCount,
    });
  } catch (error) {
    console.error("GET Notifications Error:", error);
    return res.status(500).json({ error: "Failed to fetch notifications" });
  }
});

// PATCH /api/notifications
router.patch("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { notificationId, markAll } = req.body || {};

    if (markAll) {
      await Notification.updateMany({ userId, isRead: false }, { isRead: true });
      return res.status(200).json({ message: "All notifications marked as read" });
    }

    if (!isValidObjectId(notificationId)) {
      return jsonError(res, "Valid notificationId is required", 400);
    }

    await Notification.findOneAndUpdate({ _id: notificationId, userId }, { isRead: true });
    return res.status(200).json({ message: "Notification marked as read" });
  } catch (error) {
    console.error("PATCH Notification Error:", error);
    return res.status(500).json({ error: "Failed to update notifications" });
  }
});

export default router;
