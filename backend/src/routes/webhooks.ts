import { Router, Request, Response } from "express";
import { Webhook } from "svix";
import { Profile } from "../models/Profile";

const router = Router();

// POST /api/webhooks/clerk
router.post("/clerk", async (req: Request, res: Response) => {
  const WEBHOOK_SECRET = process.env.CLERK_WEBHOOK_SECRET || process.env.SVIX_WEBHOOK_SECRET;
  if (!WEBHOOK_SECRET) {
    return res.status(500).json({ error: "Webhook secret not configured" });
  }

  const svix_id = req.headers["svix-id"] as string;
  const svix_timestamp = req.headers["svix-timestamp"] as string;
  const svix_signature = req.headers["svix-signature"] as string;

  if (!svix_id || !svix_timestamp || !svix_signature) {
    return res.status(400).json({ error: "Missing svix headers" });
  }

  const wh = new Webhook(WEBHOOK_SECRET);
  let evt: any;
  try {
    evt = wh.verify(JSON.stringify(req.body), {
      "svix-id": svix_id,
      "svix-timestamp": svix_timestamp,
      "svix-signature": svix_signature,
    });
  } catch (err) {
    console.error("Webhook verification failed:", err);
    return res.status(400).json({ error: "Invalid signature" });
  }

  const { type, data } = evt;
  if (type === "user.created" || type === "user.updated") {
    const username = data.username || `user_${data.id}`;
    const fullName = [data.first_name, data.last_name].filter(Boolean).join(" ") || "New Swapper";

    await Profile.findByIdAndUpdate(
      data.id,
      {
        _id: data.id,
        username,
        fullName,
        avatarUrl: data.image_url,
      },
      { upsert: true, new: true }
    );
  }

  return res.status(200).json({ received: true });
});

export default router;
