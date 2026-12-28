import mongoose from "mongoose";
import { Response, Request } from "express";
import { AuthenticatedRequest } from "../middlewares/isAuth";
import TryCatch from "../middlewares/trycatch";
import Order from "../models/Order";
import Restaurant from "../models/restaurant";
import Review from "../models/Review";

async function recomputeRestaurantRating(restaurantId: string) {
  const agg = await Review.aggregate([
    { $match: { restaurantId } },
    {
      $group: {
        _id: "$restaurantId",
        avgRating: { $avg: "$rating" },
        reviewCount: { $sum: 1 },
      },
    },
  ]);

  const stats = agg[0] || { avgRating: 0, reviewCount: 0 };
  const roundedAvg = Number((stats.avgRating || 0).toFixed(1));

  if (mongoose.Types.ObjectId.isValid(restaurantId)) {
    await Restaurant.findByIdAndUpdate(restaurantId, {
      avgRating: roundedAvg,
      reviewCount: stats.reviewCount || 0,
    });
  }

  return { avgRating: roundedAvg, reviewCount: stats.reviewCount || 0 };
}

export const createReview = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: "Please login first" });
    }

    const { orderId, rating, comment = "", dishRatings = [] } = req.body;

    if (!orderId || typeof orderId !== "string") {
      return res.status(400).json({ message: "orderId is required" });
    }
    const numericRating = Number(rating);
    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ message: "Rating must be an integer between 1 and 5" });
    }

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ message: "Invalid order ID" });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }
    if (order.userId.toString() !== user._id.toString()) {
      return res.status(403).json({ message: "You can only review your own orders" });
    }
    if (order.status !== "delivered") {
      return res.status(400).json({
        message: "Verified reviews can only be submitted after delivery",
      });
    }

    const existing = await Review.findOne({ orderId, userId: user._id.toString() });
    if (existing) {
      return res.status(409).json({
        message: "You have already reviewed this order",
        review: existing,
      });
    }

    // Only accept ratings for dishes actually present in this order
    const orderItemMap = new Map(order.items.map((i) => [i.itemId, i.name]));
    const cleanDishRatings: { itemId: string; name: string; rating: number }[] = [];
    if (Array.isArray(dishRatings)) {
      for (const d of dishRatings) {
        const id = typeof d?.itemId === "string" ? d.itemId : "";
        const r = Number(d?.rating);
        const name = orderItemMap.get(id);
        if (name && Number.isInteger(r) && r >= 1 && r <= 5) {
          cleanDishRatings.push({ itemId: id, name, rating: r });
        }
      }
    }

    const cleanComment = typeof comment === "string" ? comment.trim().slice(0, 500) : "";

    const review = await Review.create({
      userId: user._id.toString(),
      userName: user.name || "Nomato Customer",
      userImage: user.image || "",
      restaurantId: order.restaurantId.toString(),
      orderId: order._id.toString(),
      rating: numericRating,
      comment: cleanComment,
      dishRatings: cleanDishRatings,
      isVerifiedPurchase: true,
    });

    const stats = await recomputeRestaurantRating(order.restaurantId.toString());

    return res.status(201).json({
      message: "Thank you for your verified review!",
      review,
      ...stats,
    });
  }
);

export const getRestaurantReviews = TryCatch(
  async (req: Request, res: Response) => {
    const rawId = req.params.restaurantId;
    const restaurantId = typeof rawId === "string" ? rawId : Array.isArray(rawId) ? rawId[0] : "";

    if (!restaurantId) {
      return res.status(400).json({ message: "restaurantId is required" });
    }

    const reviews = await Review.find({ restaurantId })
      .sort({ createdAt: -1 })
      .limit(100);

    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const dishTotals = new Map<string, { name: string; sum: number; count: number }>();
    let totalRating = 0;

    for (const r of reviews) {
      totalRating += r.rating;
      distribution[r.rating] = (distribution[r.rating] || 0) + 1;
      for (const dr of r.dishRatings || []) {
        const entry = dishTotals.get(dr.itemId) || { name: dr.name, sum: 0, count: 0 };
        entry.sum += dr.rating;
        entry.count += 1;
        dishTotals.set(dr.itemId, entry);
      }
    }

    const dishAverages = Array.from(dishTotals.entries())
      .map(([itemId, v]) => ({
        itemId,
        name: v.name,
        avgRating: Number((v.sum / v.count).toFixed(1)),
        count: v.count,
      }))
      .sort((a, b) => b.avgRating - a.avgRating);

    const reviewCount = reviews.length;
    const avgRating = reviewCount > 0 ? Number((totalRating / reviewCount).toFixed(1)) : 0;

    return res.json({
      success: true,
      avgRating,
      reviewCount,
      distribution,
      dishAverages,
      reviews,
    });
  }
);

export const getOrderReview = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const rawId = req.params.orderId;
    const orderId = typeof rawId === "string" ? rawId : Array.isArray(rawId) ? rawId[0] : "";
    if (!orderId) {
      return res.status(400).json({ message: "orderId is required" });
    }

    const review = await Review.findOne({ orderId, userId: user._id.toString() });
    return res.json({ review: review || null });
  }
);
