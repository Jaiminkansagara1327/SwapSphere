import { Router, Request, Response } from "express";
import { getAuth } from "@clerk/express";
import { EscrowDeposit } from "../models/EscrowDeposit";
import { SwapRequest } from "../models/SwapRequest";
import {
  isEscrowStatus,
  isValidObjectId,
  jsonError,
  parseFutureDate,
  trimmedString,
} from "../utils/helpers";

const router = Router();
const PHYSICAL_HANDOVER_CODE = "PHYSICAL_HANDOVER";

function escrowCanReveal(deposits: Array<{ couponCode: string; verificationStatus: string }>) {
  if (deposits.length < 2) return false;
  if (deposits.some((d) => d.verificationStatus === "invalid")) return false;

  const hasPhysical = deposits.some((d) => d.couponCode === PHYSICAL_HANDOVER_CODE);
  if (!hasPhysical) return true;

  return deposits.some(
    (d) => d.couponCode !== PHYSICAL_HANDOVER_CODE && d.verificationStatus === "verified"
  );
}

// GET /api/escrow — returns plain array
router.get("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const swapRequestId = req.query.swapRequestId as string | undefined;
    if (!swapRequestId) return jsonError(res, "Missing swapRequestId parameter", 400);
    if (!isValidObjectId(swapRequestId)) return jsonError(res, "Invalid swap request id", 400);

    const swap = await SwapRequest.findById(swapRequestId);
    if (!swap) return res.status(404).json({ error: "Swap request not found" });
    if (swap.senderId !== userId && swap.receiverId !== userId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const deposits = await EscrowDeposit.find({ swapRequestId }).lean();
    const canReveal = escrowCanReveal(
      deposits.map((d: any) => ({
        couponCode: d.couponCode,
        verificationStatus: d.verificationStatus,
      }))
    );

    const formatted = deposits.map((d: any) => {
      const visible = canReveal || d.depositorId === userId || d.couponCode === PHYSICAL_HANDOVER_CODE;
      return {
        id: d._id.toString(),
        swap_request_id: d.swapRequestId.toString(),
        depositor_id: d.depositorId,
        item_id: d.itemId.toString(),
        coupon_code: visible ? d.couponCode : null,
        is_revealed: canReveal,
        coupon_expiry: d.couponExpiry ? new Date(d.couponExpiry).toISOString() : null,
        verification_status: d.verificationStatus,
        deposited_at: new Date(d.depositedAt).toISOString(),
      };
    });

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("GET Escrow Error:", error);
    return res.status(500).json({ error: "Failed to fetch escrow deposits" });
  }
});

// POST /api/escrow — accepts both camelCase and snake_case
router.post("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const body = req.body || {};
    const swapRequestId = body.swapRequestId ?? body.swap_request_id;
    const itemId = body.itemId ?? body.item_id;
    const couponCode = body.couponCode ?? body.coupon_code;
    const couponExpiry = body.couponExpiry ?? body.coupon_expiry;

    if (!isValidObjectId(swapRequestId) || !isValidObjectId(itemId)) {
      return jsonError(res, "Valid swapRequestId and itemId are required", 400);
    }

    const code = trimmedString(couponCode);
    if (!code) return jsonError(res, "Coupon code is required", 400);

    let parsedExpiry: Date | undefined;
    if (couponExpiry) {
      const result = parseFutureDate(couponExpiry, "Coupon expiry");
      if (result.error) return jsonError(res, result.error, 400);
      parsedExpiry = result.value || undefined;
    }

    const swap = await SwapRequest.findById(swapRequestId);
    if (!swap) return res.status(404).json({ error: "Swap request not found" });
    if (swap.senderId !== userId && swap.receiverId !== userId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const deposit = await EscrowDeposit.findOneAndUpdate(
      { swapRequestId, depositorId: userId },
      {
        swapRequestId,
        depositorId: userId,
        itemId,
        couponCode: code.toUpperCase(),
        couponExpiry: parsedExpiry,
        verificationStatus: "pending",
      },
      { upsert: true, new: true }
    );

    return res.status(201).json({
      id: deposit._id.toString(),
      message: "Escrow deposit recorded",
    });
  } catch (error) {
    console.error("POST Escrow Error:", error);
    return res.status(500).json({ error: "Failed to record escrow deposit" });
  }
});

// PATCH /api/escrow — accepts both camelCase and snake_case
router.patch("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const body = req.body || {};
    const depositId = body.id ?? body.deposit_id;
    const verificationStatus = body.verificationStatus ?? body.verification_status;

    if (!isValidObjectId(depositId)) return jsonError(res, "Invalid deposit id", 400);
    if (!isEscrowStatus(verificationStatus)) return jsonError(res, "Invalid verification status", 400);

    const deposit = await EscrowDeposit.findById(depositId);
    if (!deposit) return res.status(404).json({ error: "Deposit not found" });

    const swap = await SwapRequest.findById(deposit.swapRequestId);
    if (!swap || (swap.senderId !== userId && swap.receiverId !== userId)) {
      return res.status(403).json({ error: "Forbidden" });
    }

    deposit.verificationStatus = verificationStatus;
    await deposit.save();

    return res.status(200).json({ message: "Escrow deposit updated" });
  } catch (error) {
    console.error("PATCH Escrow Error:", error);
    return res.status(500).json({ error: "Failed to update escrow deposit" });
  }
});

export default router;
