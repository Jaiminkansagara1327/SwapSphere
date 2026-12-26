import { Router, Request, Response } from "express";
import { getAuth } from "@clerk/express";
import { Review } from "../models/Review";
import { ensureProfile, jsonError, trimmedString } from "../utils/helpers";

const router = Router();

// GET /api/reviews?userId=...
router.get("/", async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string | undefined;
    if (!userId) return jsonError(res, "Missing userId parameter", 400);

    const reviews = await Review.find({ revieweeId: userId })
      .populate("reviewerId", "username avatarUrl")
      .sort({ createdAt: -1 })
      .lean();

    const totalRating = reviews.reduce((sum: number, r: any) => sum + r.rating, 0);
    const averageRating = reviews.length > 0 ? (totalRating / reviews.length).toFixed(1) : "0.0";

    return res.status(200).json({
      reviews: reviews.map((r: any) => ({
        id: r._id.toString(),
        rating: r.rating,
        comment: r.comment,
        created_at: new Date(r.createdAt).toISOString(),
        reviewer:
          typeof r.reviewerId === "object" && r.reviewerId !== null
            ? { username: r.reviewerId.username, avatar_url: r.reviewerId.avatarUrl || null }
            : null,
      })),
      averageRating: parseFloat(averageRating),
      totalCount: reviews.length,
    });
  } catch (error) {
    console.error("GET Reviews Error:", error);
    return res.status(500).json({ error: "Failed to fetch reviews" });
  }
});

// POST /api/reviews
router.post("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { revieweeId, rating, comment } = req.body || {};
    if (!revieweeId || typeof revieweeId !== "string") {
      return jsonError(res, "Valid revieweeId is required", 400);
    }
    if (revieweeId === userId) {
      return jsonError(res, "You cannot review yourself", 400);
    }

    const numericRating = Number(rating);
    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      return jsonError(res, "Rating must be a whole number between 1 and 5", 400);
    }

    await ensureProfile(userId);

    const review = await Review.create({
      reviewerId: userId,
      revieweeId,
      rating: numericRating,
      comment: trimmedString(comment) || undefined,
    });

    return res.status(201).json({
      id: review._id.toString(),
      message: "Review submitted",
    });
  } catch (error) {
    console.error("POST Review Error:", error);
    return res.status(500).json({ error: "Failed to submit review" });
  }
});

export default router;
