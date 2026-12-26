import { Router, Request, Response } from "express";
import { getAuth } from "@clerk/express";
import { Message } from "../models/Message";
import { SwapRequest } from "../models/SwapRequest";
import { ensureProfile, isValidObjectId, jsonError, trimmedString } from "../utils/helpers";

const router = Router();

// GET /api/messages?swapRequestId=... — returns plain array
router.get("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const swapRequestId = req.query.swapRequestId as string | undefined;
    if (!swapRequestId || !isValidObjectId(swapRequestId)) {
      return jsonError(res, "Valid swapRequestId is required", 400);
    }

    const swap = await SwapRequest.findById(swapRequestId);
    if (!swap) return res.status(404).json({ error: "Swap not found" });
    if (swap.senderId !== userId && swap.receiverId !== userId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const messages = await Message.find({ swapRequestId })
      .populate("senderId", "_id username avatarUrl")
      .sort({ createdAt: 1 })
      .lean();

    const formatted = messages.map((m: any) => {
      const senderObj = typeof m.senderId === "object" && m.senderId !== null ? m.senderId : null;
      return {
        id: m._id.toString(),
        swap_request_id: m.swapRequestId.toString(),
        sender_id: senderObj ? String(senderObj._id) : String(m.senderId),
        content: m.content,
        created_at: new Date(m.createdAt).toISOString(),
        profiles: senderObj
          ? { username: senderObj.username, avatar_url: senderObj.avatarUrl || null }
          : null,
      };
    });

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("GET Messages Error:", error);
    return res.status(500).json({ error: "Failed to fetch messages" });
  }
});

// POST /api/messages — accepts both camelCase and snake_case
router.post("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const body = req.body || {};
    const swapRequestId = body.swapRequestId ?? body.swap_request_id;
    const content = body.content;

    if (!isValidObjectId(swapRequestId)) {
      return jsonError(res, "Valid swapRequestId is required", 400);
    }

    const text = trimmedString(content);
    if (!text) return jsonError(res, "Message content cannot be empty", 400);

    const swap = await SwapRequest.findById(swapRequestId);
    if (!swap) return res.status(404).json({ error: "Swap not found" });
    if (swap.senderId !== userId && swap.receiverId !== userId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    await ensureProfile(userId);

    const message = await Message.create({
      swapRequestId,
      senderId: userId,
      content: text,
    });

    return res.status(201).json({
      id: message._id.toString(),
      message: "Message sent",
    });
  } catch (error) {
    console.error("POST Message Error:", error);
    return res.status(500).json({ error: "Failed to send message" });
  }
});

export default router;
