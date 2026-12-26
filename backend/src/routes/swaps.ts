import { Router, Request, Response } from "express";
import { getAuth } from "@clerk/express";
import { SwapRequest } from "../models/SwapRequest";
import { Item } from "../models/Item";
import { Notification } from "../models/Notification";
import {
  ensureProfile,
  isProfileBlocked,
  isSwapStatus,
  isValidObjectId,
  jsonError,
  listingSupportsSwap,
} from "../utils/helpers";

const router = Router();

function formatSwap(s: any, viewerUserId?: string) {
  const senderObj = typeof s.senderId === "object" && s.senderId !== null ? s.senderId : null;
  const receiverObj = typeof s.receiverId === "object" && s.receiverId !== null ? s.receiverId : null;
  const senderId = senderObj ? String(senderObj._id) : String(s.senderId);
  const receiverId = receiverObj ? String(receiverObj._id) : String(s.receiverId);

  const senderItem = s.senderItemId && typeof s.senderItemId === "object" ? s.senderItemId : null;
  const receiverItem = s.receiverItemId && typeof s.receiverItemId === "object" ? s.receiverItemId : null;

  return {
    id: s._id.toString(),
    sender_id: senderId,
    receiver_id: receiverId,
    sender_item_id: senderItem ? senderItem._id.toString() : s.senderItemId?.toString() || null,
    receiver_item_id: receiverItem ? receiverItem._id.toString() : s.receiverItemId?.toString() || null,
    status: s.status,
    created_at: new Date(s.createdAt).toISOString(),
    sender_profile: senderObj
      ? { id: senderId, username: senderObj.username, avatar_url: senderObj.avatarUrl || null }
      : { id: senderId, username: "user", avatar_url: null },
    receiver_profile: receiverObj
      ? { id: receiverId, username: receiverObj.username, avatar_url: receiverObj.avatarUrl || null }
      : { id: receiverId, username: "user", avatar_url: null },
    sender_item: senderItem
      ? {
          id: senderItem._id.toString(),
          title: senderItem.title,
          description: senderItem.description || "",
          image_url: senderItem.imageUrl || null,
          category: senderItem.category || "",
          condition: senderItem.condition || "",
          is_coupon: Boolean(senderItem.isCoupon),
          coupon_code: viewerUserId === senderId ? senderItem.couponCode || null : null,
          coupon_expiry: senderItem.couponExpiry
            ? new Date(senderItem.couponExpiry).toISOString()
            : null,
        }
      : null,
    receiver_item: receiverItem
      ? {
          id: receiverItem._id.toString(),
          title: receiverItem.title,
          description: receiverItem.description || "",
          image_url: receiverItem.imageUrl || null,
          category: receiverItem.category || "",
          condition: receiverItem.condition || "",
          is_coupon: Boolean(receiverItem.isCoupon),
          coupon_code: viewerUserId === receiverId ? receiverItem.couponCode || null : null,
          coupon_expiry: receiverItem.couponExpiry
            ? new Date(receiverItem.couponExpiry).toISOString()
            : null,
        }
      : null,
  };
}

// GET /api/swaps — returns plain array
router.get("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const swaps = await SwapRequest.find({
      $or: [{ senderId: userId }, { receiverId: userId }],
    })
      .populate("senderId", "_id username avatarUrl")
      .populate("receiverId", "_id username avatarUrl")
      .populate("senderItemId", "title imageUrl")
      .populate("receiverItemId", "title imageUrl")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json(swaps.map((s: any) => formatSwap(s, userId)));
  } catch (error) {
    console.error("GET Swaps Error:", error);
    return res.status(500).json({ error: "Failed to fetch swaps" });
  }
});

// POST /api/swaps — accepts both camelCase and snake_case
router.post("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const body = req.body || {};
    const receiverItemId = body.receiverItemId ?? body.receiver_item_id;
    const senderItemIdInput = body.senderItemId ?? body.sender_item_id;

    if (!isValidObjectId(receiverItemId)) {
      return jsonError(res, "Valid receiverItemId is required", 400);
    }

    const receiverItem = await Item.findOne({ _id: receiverItemId, isDeleted: { $ne: true } });
    if (!receiverItem) return res.status(404).json({ error: "Target item not found" });
    if (receiverItem.userId === userId) {
      return jsonError(res, "You cannot propose a swap for your own item", 400);
    }
    if (receiverItem.status !== "Available") {
      return jsonError(res, "Target item is not available for swap", 400);
    }
    if (!listingSupportsSwap(receiverItem.listingType)) {
      return jsonError(res, "Target item is only available for direct purchase", 400);
    }

    let senderItemId: string | undefined;
    if (senderItemIdInput) {
      if (!isValidObjectId(senderItemIdInput)) {
        return jsonError(res, "Invalid senderItemId", 400);
      }
      const senderItem = await Item.findOne({ _id: senderItemIdInput, isDeleted: { $ne: true } });
      if (!senderItem || senderItem.userId !== userId) {
        return jsonError(res, "You do not own the offered item", 403);
      }
      if (senderItem.status !== "Available") {
        return jsonError(res, "Your offered item is not available", 400);
      }
      senderItemId = senderItem._id.toString();
    }

    const profile = await ensureProfile(userId);
    if (isProfileBlocked(profile)) {
      return jsonError(res, "Your account is restricted from creating swap requests", 403);
    }

    const swap = await SwapRequest.create({
      senderId: userId,
      receiverId: receiverItem.userId,
      senderItemId,
      receiverItemId: receiverItem._id,
      status: "Pending",
    });

    await Notification.create({
      userId: receiverItem.userId,
      title: "New Swap Proposal",
      message: `@${profile.username} proposed a swap for "${receiverItem.title}".`,
      isRead: false,
    }).catch(() => {});

    return res.status(201).json({
      id: swap._id.toString(),
      swapRequestId: swap._id.toString(),
      message: "Swap request sent",
    });
  } catch (error) {
    console.error("POST Swap Error:", error);
    return res.status(500).json({ error: "Failed to create swap request" });
  }
});

// GET /api/swaps/:id — returns swap object directly
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const id = req.params.id;
    if (!isValidObjectId(id)) return jsonError(res, "Invalid swap id", 400);

    const swap: any = await SwapRequest.findById(id)
      .populate("senderId", "_id username avatarUrl")
      .populate("receiverId", "_id username avatarUrl")
      .populate("senderItemId")
      .populate("receiverItemId")
      .lean();

    if (!swap) return res.status(404).json({ error: "Swap not found" });

    const sId = typeof swap.senderId === "object" ? String(swap.senderId._id) : String(swap.senderId);
    const rId =
      typeof swap.receiverId === "object" ? String(swap.receiverId._id) : String(swap.receiverId);

    if (sId !== userId && rId !== userId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    return res.status(200).json(formatSwap(swap, userId));
  } catch (error) {
    console.error("GET Swap by ID Error:", error);
    return res.status(500).json({ error: "Failed to fetch swap" });
  }
});

// PATCH /api/swaps/:id
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const id = req.params.id;
    if (!isValidObjectId(id)) return jsonError(res, "Invalid swap id", 400);

    const swap = await SwapRequest.findById(id);
    if (!swap) return res.status(404).json({ error: "Swap not found" });

    if (swap.senderId !== userId && swap.receiverId !== userId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const { status } = req.body || {};
    if (!isSwapStatus(status)) return jsonError(res, "Invalid swap status", 400);

    swap.status = status;
    await swap.save();

    if (status === "Completed") {
      await Item.findByIdAndUpdate(swap.receiverItemId, { status: "Swapped" });
      if (swap.senderItemId) {
        await Item.findByIdAndUpdate(swap.senderItemId, { status: "Swapped" });
      }
    } else if (status === "Rejected" || status === "Cancelled") {
      await Item.findByIdAndUpdate(swap.receiverItemId, { status: "Available" });
      if (swap.senderItemId) {
        await Item.findByIdAndUpdate(swap.senderItemId, { status: "Available" });
      }
    }

    return res.status(200).json({ message: "Swap status updated", status });
  } catch (error) {
    console.error("PATCH Swap Error:", error);
    return res.status(500).json({ error: "Failed to update swap" });
  }
});

export default router;
