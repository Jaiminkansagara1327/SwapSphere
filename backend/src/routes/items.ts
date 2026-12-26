import { Router, Request, Response } from "express";
import { getAuth } from "@clerk/express";
import { Item } from "../models/Item";
import {
  ensureProfile,
  isListingType,
  isProfileBlocked,
  isValidObjectId,
  jsonError,
  listingSupportsSale,
  parseFutureDate,
  parseOptionalPositiveInt,
  trimmedString,
} from "../utils/helpers";

const router = Router();

function formatItem(item: any, viewerUserId: string | null) {
  const userObj = typeof item.userId === "object" && item.userId !== null ? item.userId : null;
  const ownerId = userObj ? String(userObj._id) : String(item.userId);
  const isOwner = !!viewerUserId && viewerUserId === ownerId;
  const expiryIso = item.couponExpiry ? new Date(item.couponExpiry).toISOString() : null;

  return {
    id: item._id.toString(),
    user_id: ownerId,
    title: item.title,
    description: item.description,
    category: item.category,
    condition: item.condition,
    image_url: item.imageUrl || null,
    preferred_trade: item.preferredTrade || null,
    coupon_code: isOwner ? item.couponCode || null : null,
    couponCode: isOwner ? item.couponCode || undefined : undefined,
    coupon_expiry: expiryIso,
    couponExpiry: expiryIso || undefined,
    is_coupon: Boolean(item.isCoupon),
    price: item.price ?? null,
    status: item.status,
    listing_type: item.listingType || "SWAP_ONLY",
    selling_price: item.sellingPrice ?? null,
    brand: item.brand || null,
    voucher_value: item.voucherValue ?? null,
    created_at: new Date(item.createdAt).toISOString(),
    profiles: userObj
      ? {
          id: ownerId,
          username: userObj.username,
          avatar_url: userObj.avatarUrl || null,
        }
      : null,
  };
}

// GET /api/items — returns plain array matching frontend expectations
router.get("/", async (req: Request, res: Response) => {
  try {
    const userIdFilter = req.query.userId as string | undefined;
    const categoryFilter = req.query.category as string | undefined;
    const searchFilter = req.query.search as string | undefined;
    const listingTypeFilter = req.query.listingType as string | undefined;
    const minValueFilter = req.query.minValue as string | undefined;
    const maxValueFilter = req.query.maxValue as string | undefined;

    const whereClause: Record<string, any> = {
      isDeleted: { $ne: true },
    };

    if (userIdFilter) {
      whereClause.userId = userIdFilter;
    } else {
      whereClause.status = "Available";
      whereClause.verificationStatus = "Approved";
      whereClause.isSuspicious = { $ne: true };
    }

    if (categoryFilter && categoryFilter !== "All") {
      whereClause.category = { $regex: `^${escapeRegex(categoryFilter)}$`, $options: "i" };
    }

    if (listingTypeFilter && listingTypeFilter !== "All") {
      whereClause.listingType = listingTypeFilter;
    }

    if (minValueFilter || maxValueFilter) {
      const min = minValueFilter ? parseInt(minValueFilter, 10) : undefined;
      const max = maxValueFilter ? parseInt(maxValueFilter, 10) : undefined;
      if (
        (minValueFilter && (isNaN(min!) || min! < 0)) ||
        (maxValueFilter && (isNaN(max!) || max! < 0))
      ) {
        return jsonError(res, "Price filters must be valid positive numbers", 400);
      }
      if (min !== undefined && max !== undefined && min > max) {
        return jsonError(res, "Minimum price cannot be greater than maximum price", 400);
      }

      whereClause.sellingPrice = {};
      if (min !== undefined && !isNaN(min)) whereClause.sellingPrice.$gte = min;
      if (max !== undefined && !isNaN(max)) whereClause.sellingPrice.$lte = max;
    }

    if (searchFilter && searchFilter.trim()) {
      const s = escapeRegex(searchFilter.trim());
      whereClause.$or = [
        { title: { $regex: s, $options: "i" } },
        { brand: { $regex: s, $options: "i" } },
        { description: { $regex: s, $options: "i" } },
      ];
    }

    const items = await Item.find(whereClause)
      .populate("userId", "_id username avatarUrl")
      .sort({ createdAt: -1 })
      .lean();

    const { userId } = getAuth(req);
    return res.status(200).json(items.map((item: any) => formatItem(item, userId)));
  } catch (error) {
    console.error("GET Items Error:", error);
    return res.status(500).json({ error: "Failed to fetch items" });
  }
});

// POST /api/items — accepts both camelCase and snake_case payloads
router.post("/", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonError(res, "Invalid JSON payload", 400);
    }

    const title = trimmedString(body.title);
    const description = trimmedString(body.description);
    const category = trimmedString(body.category);
    const condition = trimmedString(body.condition);

    if (!title || !description || !category || !condition) {
      return jsonError(res, "Title, description, category, and condition are required", 400);
    }

    const listingType = body.listingType ?? body.listing_type ?? "SWAP_ONLY";
    if (!isListingType(listingType)) {
      return jsonError(res, "Invalid listing type", 400);
    }

    const couponCode = trimmedString(body.couponCode ?? body.coupon_code);
    const isCoupon = body.isCoupon ?? body.is_coupon ?? Boolean(couponCode);
    if (isCoupon && !couponCode) {
      return jsonError(res, "Coupon code is required for coupon listings", 400);
    }

    const rawExpiry = body.couponExpiry ?? body.coupon_expiry;
    let couponExpiry: Date | null = null;
    if (isCoupon || rawExpiry) {
      const parsedExpiry = parseFutureDate(rawExpiry, "Coupon expiry");
      if (parsedExpiry.error) return jsonError(res, parsedExpiry.error, 400);
      couponExpiry = parsedExpiry.value;
    }

    const parsedSellingPrice = parseOptionalPositiveInt(
      body.sellingPrice ?? body.selling_price,
      "Selling price"
    );
    if (parsedSellingPrice.error) return jsonError(res, parsedSellingPrice.error, 400);

    const parsedPrice = parseOptionalPositiveInt(body.price, "Price");
    if (parsedPrice.error) return jsonError(res, parsedPrice.error, 400);

    const parsedVoucherValue = parseOptionalPositiveInt(
      body.voucherValue ?? body.voucher_value,
      "Voucher value"
    );
    if (parsedVoucherValue.error) return jsonError(res, parsedVoucherValue.error, 400);

    const sellingPrice = parsedSellingPrice.value ?? parsedPrice.value;
    if (listingSupportsSale(listingType) && sellingPrice === null) {
      return jsonError(res, "Selling price is required when item is available for sale", 400);
    }

    const profile = await ensureProfile(userId);
    if (isProfileBlocked(profile)) {
      return jsonError(res, "Your account is restricted from creating listings", 403);
    }

    const newItem = await Item.create({
      userId,
      title,
      description,
      category,
      condition,
      imageUrl: trimmedString(body.imageUrl ?? body.image_url) || undefined,
      preferredTrade: trimmedString(body.preferredTrade ?? body.preferred_trade) || undefined,
      couponCode: couponCode ? couponCode.toUpperCase() : undefined,
      couponExpiry: couponExpiry || undefined,
      isCoupon: Boolean(isCoupon),
      price: sellingPrice ?? undefined,
      listingType,
      sellingPrice: sellingPrice ?? undefined,
      brand: trimmedString(body.brand) || undefined,
      voucherValue: parsedVoucherValue.value ?? undefined,
      status: "Available",
      verificationStatus: "Approved",
    });

    return res.status(201).json({
      id: newItem._id.toString(),
      message: "Item listed successfully",
    });
  } catch (error) {
    console.error("POST Item Error:", error);
    return res.status(500).json({ error: "Failed to create listing" });
  }
});

// GET /api/items/:id — returns item object directly
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    if (!isValidObjectId(id)) return jsonError(res, "Invalid item id", 400);

    const item: any = await Item.findOne({ _id: id, isDeleted: { $ne: true } })
      .populate("userId", "_id username fullName avatarUrl trustScore isVerified")
      .lean();

    if (!item) return res.status(404).json({ error: "Item not found" });

    const { userId } = getAuth(req);
    return res.status(200).json(formatItem(item, userId));
  } catch (error) {
    console.error("GET Item by ID Error:", error);
    return res.status(500).json({ error: "Failed to fetch item" });
  }
});

// PATCH /api/items/:id — accepts both camelCase and snake_case
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const id = req.params.id;
    if (!isValidObjectId(id)) return jsonError(res, "Invalid item id", 400);

    const existing = await Item.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!existing) return res.status(404).json({ error: "Item not found" });
    if (existing.userId !== userId) return res.status(403).json({ error: "Forbidden" });

    const body = req.body || {};
    const updates: Record<string, any> = {};

    if (body.title !== undefined) updates.title = trimmedString(body.title) || existing.title;
    if (body.description !== undefined)
      updates.description = trimmedString(body.description) || existing.description;
    if (body.category !== undefined)
      updates.category = trimmedString(body.category) || existing.category;
    if (body.condition !== undefined)
      updates.condition = trimmedString(body.condition) || existing.condition;

    const imageUrlVal = body.imageUrl !== undefined ? body.imageUrl : body.image_url;
    if (imageUrlVal !== undefined) updates.imageUrl = trimmedString(imageUrlVal);

    const preferredTradeVal =
      body.preferredTrade !== undefined ? body.preferredTrade : body.preferred_trade;
    if (preferredTradeVal !== undefined) updates.preferredTrade = trimmedString(preferredTradeVal);

    const listingTypeVal = body.listingType !== undefined ? body.listingType : body.listing_type;
    if (listingTypeVal !== undefined && isListingType(listingTypeVal)) {
      updates.listingType = listingTypeVal;
    }

    const sellingPriceVal = body.sellingPrice !== undefined ? body.sellingPrice : body.selling_price;
    if (sellingPriceVal !== undefined) {
      const parsed = parseOptionalPositiveInt(sellingPriceVal, "Selling price");
      if (parsed.error) return jsonError(res, parsed.error, 400);
      updates.sellingPrice = parsed.value;
      updates.price = parsed.value;
    } else if (body.price !== undefined) {
      const parsed = parseOptionalPositiveInt(body.price, "Price");
      if (parsed.error) return jsonError(res, parsed.error, 400);
      updates.price = parsed.value;
      updates.sellingPrice = parsed.value;
    }

    const voucherValueVal = body.voucherValue !== undefined ? body.voucherValue : body.voucher_value;
    if (voucherValueVal !== undefined) {
      const parsed = parseOptionalPositiveInt(voucherValueVal, "Voucher value");
      if (parsed.error) return jsonError(res, parsed.error, 400);
      updates.voucherValue = parsed.value;
    }

    const couponCodeVal = body.couponCode !== undefined ? body.couponCode : body.coupon_code;
    if (couponCodeVal !== undefined) {
      const code = trimmedString(couponCodeVal);
      if (code) {
        updates.couponCode = code.toUpperCase();
        updates.isCoupon = true;
      }
    }

    const couponExpiryVal = body.couponExpiry !== undefined ? body.couponExpiry : body.coupon_expiry;
    if (couponExpiryVal !== undefined && couponExpiryVal !== null && couponExpiryVal !== "") {
      const parsedExpiry = parseFutureDate(couponExpiryVal, "Coupon expiry");
      if (parsedExpiry.error) return jsonError(res, parsedExpiry.error, 400);
      updates.couponExpiry = parsedExpiry.value;
    }

    if (body.brand !== undefined) updates.brand = trimmedString(body.brand);

    await Item.findByIdAndUpdate(id, updates);
    return res.status(200).json({ message: "Item updated successfully" });
  } catch (error) {
    console.error("PATCH Item Error:", error);
    return res.status(500).json({ error: "Failed to update item" });
  }
});

// DELETE /api/items/:id
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const id = req.params.id;
    if (!isValidObjectId(id)) return jsonError(res, "Invalid item id", 400);

    const existing = await Item.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!existing) return res.status(404).json({ error: "Item not found" });
    if (existing.userId !== userId) return res.status(403).json({ error: "Forbidden" });

    await Item.findByIdAndUpdate(id, { isDeleted: true });
    return res.status(200).json({ message: "Item deleted successfully" });
  } catch (error) {
    console.error("DELETE Item Error:", error);
    return res.status(500).json({ error: "Failed to delete item" });
  }
});

// POST /api/items/:id/buy
router.post("/:id/buy", async (req: Request, res: Response) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const id = req.params.id;
    if (!isValidObjectId(id)) return jsonError(res, "Invalid item id", 400);

    const item = await Item.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!item) return res.status(404).json({ error: "Item not found" });
    if (item.userId === userId) return jsonError(res, "You cannot buy your own listing", 400);
    if (item.status !== "Available") return jsonError(res, "Item is no longer available", 400);
    if (!listingSupportsSale(item.listingType)) {
      return jsonError(res, "This item is only available for swap", 400);
    }

    const buyer = await ensureProfile(userId);
    if (isProfileBlocked(buyer)) {
      return jsonError(res, "Your account is restricted from purchasing items", 403);
    }

    item.status = "Sold";
    await item.save();

    return res.status(200).json({
      message: "Purchase completed successfully",
      couponCode: item.couponCode || null,
      couponExpiry: item.couponExpiry ? item.couponExpiry.toISOString() : null,
      status: item.status,
    });
  } catch (error) {
    console.error("POST Buy Item Error:", error);
    return res.status(500).json({ error: "Failed to complete purchase" });
  }
});

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export default router;
