import mongoose from "mongoose";
import { AuthenticatedRequest } from "../middlewares/isAuth";
import TryCatch from "../middlewares/trycatch";
import Cart from "../models/Cart";
import MenuItem from "../models/MenuItems";
import Restaurant from "../models/restaurant";
import { Response } from "express";

const MAX_ITEM_QTY = 20;

export const addToCart = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      return res.status(401).json({ message: "Please login first" });
    }

    const userId = req.user._id;
    const { restaurantId, itemId } = req.body;

    if (
      !mongoose.Types.ObjectId.isValid(restaurantId) ||
      !mongoose.Types.ObjectId.isValid(itemId)
    ) {
      return res.status(400).json({ message: "Invalid restaurant or item ID" });
    }

    const [restaurant, item] = await Promise.all([
      Restaurant.findById(restaurantId),
      MenuItem.findById(itemId),
    ]);

    if (!restaurant) {
      return res.status(404).json({ message: "Restaurant not found" });
    }
    if (!restaurant.isOpen) {
      return res.status(400).json({ message: "Restaurant is currently closed" });
    }
    if (!item || item.restaurantId.toString() !== restaurantId.toString()) {
      return res.status(404).json({ message: "Menu item not found for this restaurant" });
    }
    if (!item.isAvailable) {
      return res.status(400).json({ message: "This item is currently sold out" });
    }

    const cartFromDifferentRestaurant = await Cart.findOne({
      userId,
      restaurantId: { $ne: restaurantId },
    });

    if (cartFromDifferentRestaurant) {
      return res.status(400).json({
        message:
          "You can order from only one restaurant at a time. Please clear your cart first to add items from this restaurant.",
      });
    }

    const existing = await Cart.findOne({ userId, restaurantId, itemId });
    if (existing && existing.quauntity >= MAX_ITEM_QTY) {
      return res.status(400).json({
        message: `Maximum ${MAX_ITEM_QTY} units per item allowed`,
      });
    }

    const cartItem = await Cart.findOneAndUpdate(
      { userId, restaurantId, itemId },
      {
        $inc: { quauntity: 1 },
        $setOnInsert: { userId, restaurantId, itemId },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.json({
      message: "Item added to cart",
      cart: cartItem,
    });
  }
);

export const fetchMyCart = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      return res.status(401).json({ message: "Please login first" });
    }

    const userId = req.user._id;

    const cartItems = await Cart.find({ userId })
      .populate("itemId")
      .populate("restaurantId");

    let subtotal = 0;
    let cartLength = 0;
    const validCartItems = [];

    for (const cartItem of cartItems) {
      const item: any = cartItem.itemId;
      if (item && typeof item.price === "number") {
        subtotal += item.price * cartItem.quauntity;
        cartLength += cartItem.quauntity;
        validCartItems.push(cartItem);
      } else {
        // Clean up orphaned cart rows whose menu item was deleted
        await Cart.deleteOne({ _id: cartItem._id });
      }
    }

    return res.json({
      success: true,
      cartLength,
      subtotal,
      cart: validCartItems,
    });
  }
);

export const incrementCartItem = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?._id;
    const { itemId } = req.body;

    if (!userId || !itemId || !mongoose.Types.ObjectId.isValid(itemId)) {
      return res.status(400).json({ message: "Invalid request parameters" });
    }

    const existing = await Cart.findOne({ userId, itemId });
    if (!existing) {
      return res.status(404).json({ message: "Item not found in cart" });
    }
    if (existing.quauntity >= MAX_ITEM_QTY) {
      return res.status(400).json({
        message: `Maximum ${MAX_ITEM_QTY} units per item allowed`,
      });
    }

    const cartItem = await Cart.findOneAndUpdate(
      { userId, itemId, quauntity: { $lt: MAX_ITEM_QTY } },
      { $inc: { quauntity: 1 } },
      { new: true }
    );

    return res.json({
      message: "Quantity increased",
      cartItem,
    });
  }
);

export const decrementCartItem = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?._id;
    const { itemId } = req.body;

    if (!userId || !itemId || !mongoose.Types.ObjectId.isValid(itemId)) {
      return res.status(400).json({ message: "Invalid request parameters" });
    }

    // Atomic decrement when quantity >= 2 (prevents negative race conditions)
    const decremented = await Cart.findOneAndUpdate(
      { userId, itemId, quauntity: { $gte: 2 } },
      { $inc: { quauntity: -1 } },
      { new: true }
    );

    if (decremented) {
      return res.json({
        message: "Quantity decreased",
        cartItem: decremented,
      });
    }

    const removed = await Cart.findOneAndDelete({ userId, itemId });
    if (!removed) {
      return res.status(404).json({ message: "Item not found in cart" });
    }

    return res.json({
      message: "Item removed from cart",
    });
  }
);

export const removeCartItem = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?._id;
    const rawId = req.params.itemId;
    const itemId = typeof rawId === "string" ? rawId : Array.isArray(rawId) ? rawId[0] : "";

    if (!userId || !itemId || !mongoose.Types.ObjectId.isValid(itemId)) {
      return res.status(400).json({ message: "Invalid item ID" });
    }

    const removed = await Cart.findOneAndDelete({ userId, itemId });
    if (!removed) {
      return res.status(404).json({ message: "Item not found in cart" });
    }

    return res.json({ message: "Item removed from cart" });
  }
);

export const clearCart = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?._id;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    await Cart.deleteMany({ userId });

    return res.json({ message: "Cart cleared successfully" });
  }
);
