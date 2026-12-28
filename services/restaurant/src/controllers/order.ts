import axios from "axios";
import { AuthenticatedRequest } from "../middlewares/isAuth";
import TryCatch from "../middlewares/trycatch";
import Address from "../models/Address";
import Cart from "../models/Cart";
import { IMenuItem } from "../models/MenuItems";
import Order from "../models/Order";
import Restaurant, { IRestaurant } from "../models/restaurant";
import { Response, Request } from "express";

const VALID_PAYMENT_METHODS = new Set(["razorpay", "cod", "stripe"]);

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  placed: ["accepted", "cancelled"],
  accepted: ["preparing", "cancelled"],
  preparing: ["ready_for_rider", "cancelled"],
  ready_for_rider: ["rider_assigned", "cancelled"],
  rider_assigned: ["picked_up", "cancelled"],
  picked_up: ["delivered"],
  delivered: [],
  cancelled: [],
};

const RIDER_ALLOWED_STATUSES = new Set(["picked_up", "delivered"]);

function calculateCoupon(
  rawCode: unknown,
  subtotal: number,
  baseDeliveryFee: number
): { code: string | null; discount: number; deliveryFee: number; error?: string } {
  if (typeof rawCode !== "string" || !rawCode.trim()) {
    return { code: null, discount: 0, deliveryFee: baseDeliveryFee };
  }
  const code = rawCode.trim().toUpperCase();
  if (code === "NOMATO50") {
    const discount = Math.min(100, Math.round(subtotal * 0.5));
    return { code, discount, deliveryFee: baseDeliveryFee };
  }
  if (code === "FEAST20") {
    if (subtotal < 499) {
      return { code: null, discount: 0, deliveryFee: baseDeliveryFee, error: "FEAST20 requires minimum order ₹499" };
    }
    return { code, discount: Math.round(subtotal * 0.2), deliveryFee: baseDeliveryFee };
  }
  if (code === "FREEDEL") {
    if (subtotal < 299) {
      return { code: null, discount: 0, deliveryFee: baseDeliveryFee, error: "FREEDEL requires minimum order ₹299" };
    }
    return { code, discount: 0, deliveryFee: 0 };
  }
  return { code: null, discount: 0, deliveryFee: baseDeliveryFee, error: `Invalid promo code "${code}"` };
}

export const createOrder = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: "Unauthorized, please login first" });
    }

    const { paymentMethod = "razorpay", addressId, couponCode } = req.body;

    if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
      return res.status(400).json({ message: "Unsupported payment method" });
    }

    if (!addressId) {
      return res.status(400).json({ message: "Delivery address is required" });
    }

    const address = await Address.findOne({ _id: addressId, userId: user._id });
    if (!address) {
      return res.status(404).json({ message: "Selected delivery address not found" });
    }

    const getDistanceKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
      const R = 6371;
      const dLat = ((lat2 - lat1) * Math.PI) / 180;
      const dLon = ((lon2 - lon1) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
          Math.cos((lat2 * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      return +(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2);
    };

    const cartItems = await Cart.find({ userId: user._id })
      .populate<{ itemId: IMenuItem }>("itemId")
      .populate<{ restaurantId: IRestaurant }>("restaurantId");

    if (cartItems.length === 0) {
      return res.status(400).json({ message: "Cart is empty" });
    }

    const firstCartItem = cartItems[0];
    if (!firstCartItem || !firstCartItem.restaurantId) {
      return res.status(400).json({ message: "Invalid Cart data" });
    }

    const restaurantObj = firstCartItem.restaurantId as any;
    const restaurantId = restaurantObj._id.toString();

    const restaurant = await Restaurant.findById(restaurantId);
    if (!restaurant) {
      return res.status(404).json({ message: "Restaurant not found" });
    }
    if (!restaurant.isOpen) {
      return res.status(400).json({ message: "Restaurant is currently closed" });
    }

    let distance = 2.5;
    if (address.location?.coordinates && restaurant.autoLocation?.coordinates) {
      distance = getDistanceKm(
        address.location.coordinates[1],
        address.location.coordinates[0],
        restaurant.autoLocation.coordinates[1],
        restaurant.autoLocation.coordinates[0]
      );
    }

    let subtotal = 0;
    const orderItems = [];

    for (const cart of cartItems) {
      const restId = (cart.restaurantId as any)?._id?.toString();
      if (restId && restId !== restaurantId) {
        return res.status(400).json({ message: "All cart items must belong to the same restaurant" });
      }
      const item = cart.itemId as any;
      if (!item) {
        return res.status(400).json({ message: "One or more cart items are no longer available" });
      }
      if (item.isAvailable === false) {
        return res.status(400).json({ message: `"${item.name}" is currently sold out` });
      }

      subtotal += item.price * cart.quauntity;
      orderItems.push({
        itemId: item._id.toString(),
        name: item.name,
        price: item.price,
        quauntity: cart.quauntity,
      });
    }

    const baseDeliveryFee = subtotal < 250 ? 49 : 0;
    const coupon = calculateCoupon(couponCode, subtotal, baseDeliveryFee);
    if (coupon.error) {
      return res.status(400).json({ message: coupon.error });
    }

    const platfromFee = 7;
    const totalAmount = Math.max(1, subtotal - coupon.discount + coupon.deliveryFee + platfromFee);

    const [longitude, latitude] = address.location?.coordinates || [77.209, 28.6139];
    const riderAmount = Math.max(40, Math.ceil(distance) * 17);

    const isCod = paymentMethod === "cod";
    const expiresAt = isCod ? undefined : new Date(Date.now() + 15 * 60 * 1000);

    const order = await Order.create({
      userId: user._id.toString(),
      restaurantId,
      restaurantName: restaurant.name,
      riderId: null,
      distance,
      riderAmount,
      items: orderItems,
      subtotal,
      discount: coupon.discount,
      couponCode: coupon.code,
      deliveryFee: coupon.deliveryFee,
      platfromFee,
      totalAmount,
      addressId: address._id.toString(),
      deliveryAddress: {
        fromattedAddress: address.formattedAddress,
        mobile: address.mobile,
        latitude,
        longitude,
      },
      paymentMethod,
      // COD is pending until rider completes delivery!
      paymentStatus: "pending",
      status: "placed",
      expiresAt,
    });

    // Only clear cart immediately for COD; for online payments clear once payment succeeds
    if (isCod) {
      await Cart.deleteMany({ userId: user._id });

      try {
        const realtimeUrl = process.env.REALTIME_SERVICE || "http://127.0.0.1:5005";
        await axios.post(
          `${realtimeUrl}/api/v1/internal/emit`,
          {
            event: "order:new",
            room: `restaurant:${restaurant._id}`,
            payload: { orderId: order._id },
          },
          {
            headers: {
              "x-internal-key": process.env.INTERNAL_SERVICE_KEY || "internal_secret_key",
            },
          }
        );
      } catch {
        // Non-blocking
      }
    }

    return res.status(201).json({
      message: "Order created successfully",
      orderId: order._id.toString(),
      amount: totalAmount,
      order,
    });
  }
);

export const fetchOrderForPayment = TryCatch(
  async (req: Request, res: Response) => {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }
    if (order.paymentStatus === "paid") {
      return res.status(409).json({ message: "Order is already paid" });
    }
    if (order.status === "cancelled") {
      return res.status(400).json({ message: "Cannot pay for a cancelled order" });
    }

    return res.json({
      orderId: order._id,
      amount: order.totalAmount,
      currency: "INR",
    });
  }
);

export const handlePaymentSuccess = TryCatch(
  async (req: Request, res: Response) => {
    const { orderId, paymentId, provider } = req.body;

    const existing = await Order.findById(orderId);
    if (!existing) {
      return res.status(404).json({ message: "Order not found" });
    }
    // Idempotency: ignore duplicate payment callbacks cleanly
    if (existing.paymentStatus === "paid") {
      return res.json({
        message: "Payment already recorded",
        order: existing,
      });
    }

    const order = await Order.findOneAndUpdate(
      { _id: orderId },
      {
        $set: {
          paymentStatus: "paid",
          paymentId: paymentId || null,
          paymentProvider: provider || "razorpay",
          status: existing.status === "cancelled" ? "cancelled" : "placed",
        },
        $unset: {
          expiresAt: 1,
        },
      },
      { new: true }
    );

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    // Now that online payment succeeded, clear the customer's cart
    await Cart.deleteMany({ userId: order.userId });

    try {
      const realtimeUrl = process.env.REALTIME_SERVICE || "http://127.0.0.1:5005";
      await axios.post(
        `${realtimeUrl}/api/v1/internal/emit`,
        {
          event: "order:new",
          room: `restaurant:${order.restaurantId}`,
          payload: { orderId: order._id },
        },
        {
          headers: {
            "x-internal-key": process.env.INTERNAL_SERVICE_KEY || "internal_secret_key",
          },
        }
      );
    } catch {
      // Non-blocking
    }

    return res.json({
      message: "Payment recorded successfully",
      order,
    });
  }
);

export const cancelMyOrder = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }
    if (order.userId.toString() !== user._id.toString()) {
      return res.status(403).json({ message: "Forbidden: not your order" });
    }
    if (order.status !== "placed") {
      return res.status(400).json({
        message: "Order can only be cancelled before the restaurant accepts it",
      });
    }

    order.status = "cancelled";
    order.cancelledAt = new Date();
    order.cancelReason = typeof req.body?.reason === "string" ? req.body.reason.slice(0, 200) : "Cancelled by customer";
    await order.save();

    try {
      const realtimeUrl = process.env.REALTIME_SERVICE || "http://127.0.0.1:5005";
      await axios.post(
        `${realtimeUrl}/api/v1/internal/emit`,
        {
          event: "order:update",
          room: `restaurant:${order.restaurantId}`,
          payload: { orderId: order._id, status: "cancelled" },
        },
        {
          headers: {
            "x-internal-key": process.env.INTERNAL_SERVICE_KEY || "internal_secret_key",
          },
        }
      );
    } catch {
      // Non-blocking
    }

    return res.json({ message: "Order cancelled successfully", order });
  }
);

export const fetchRestaurantOrders = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    const { restaurantId } = req.params;

    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const restaurant = await Restaurant.findById(restaurantId);
    if (!restaurant || restaurant.ownerId.toString() !== user._id.toString()) {
      return res.status(403).json({ message: "Forbidden: not your restaurant" });
    }

    const limit = req.query.limit ? Number(req.query.limit) : 0;

    const orders = await Order.find({ restaurantId })
      .sort({ createdAt: -1 })
      .limit(limit);

    return res.json({
      success: true,
      count: orders.length,
      orders,
    });
  }
);

const ALLOWED_STATUSES = [
  "accepted",
  "preparing",
  "ready_for_rider",
  "picked_up",
  "delivered",
  "cancelled",
] as const;

export const updateOrderStatus = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    const { orderId } = req.params;
    const { status } = req.body;

    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({ message: "Invalid order status" });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const ownedRestaurant = await Restaurant.findById(order.restaurantId);
    if (!ownedRestaurant || ownedRestaurant.ownerId.toString() !== user._id.toString()) {
      return res.status(403).json({ message: "Forbidden: not your restaurant order" });
    }

    const allowedNext = ALLOWED_TRANSITIONS[order.status] || [];
    if (!allowedNext.includes(status)) {
      return res.status(400).json({
        message: `Cannot transition order from "${order.status}" to "${status}"`,
      });
    }

    order.status = status;
    if (status === "delivered" && order.paymentMethod === "cod") {
      order.paymentStatus = "paid";
    }
    if (status === "cancelled") {
      order.cancelledAt = new Date();
    }
    await order.save();

    const realtimeUrl = process.env.REALTIME_SERVICE || "http://127.0.0.1:5005";
    const riderServiceUrl = process.env.RIDER_SERVICE || "http://127.0.0.1:5003";
    const internalKey = process.env.INTERNAL_SERVICE_KEY || "internal_secret_key";

    try {
      await axios.post(
        `${realtimeUrl}/api/v1/internal/emit`,
        {
          event: "order:update",
          room: `user:${order.userId}`,
          payload: { orderId: order._id, status: order.status },
        },
        { headers: { "x-internal-key": internalKey } }
      );
    } catch {
      // Non-blocking
    }

    if (status === "ready_for_rider") {
      try {
        await axios.post(
          `${riderServiceUrl}/api/rider/broadcast-order`,
          { orderId: order._id.toString(), restaurantId: order.restaurantId.toString() },
          { headers: { "x-internal-key": internalKey } }
        );
      } catch (err) {
        console.warn("Call to rider broadcast-order failed:", err);
      }

      try {
        await axios.post(
          `${realtimeUrl}/api/v1/internal/emit`,
          {
            event: "order:available",
            room: "riders",
            payload: { orderId: order._id.toString(), restaurantId: order.restaurantId.toString() },
          },
          { headers: { "x-internal-key": internalKey } }
        );
      } catch {
        // Non-blocking
      }
    }

    return res.json({ message: "Order status updated successfully", order });
  }
);

export const getMyOrders = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const orders = await Order.find({ userId: req.user._id.toString() }).sort({
      createdAt: -1,
    });

    return res.json({ orders });
  }
);

export const fetchSingleOrder = TryCatch(
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const requesterId = req.user._id.toString();
    const isCustomer = order.userId?.toString() === requesterId;
    const isRider = order.riderId?.toString() === requesterId;
    const isAdmin = req.user.role === "admin";
    let isOwner = false;
    if (!isCustomer && !isRider && !isAdmin && req.user.role === "seller") {
      const rest = await Restaurant.findById(order.restaurantId);
      isOwner = Boolean(rest && rest.ownerId.toString() === requesterId);
    }
    if (!isCustomer && !isRider && !isAdmin && !isOwner) {
      return res.status(403).json({ message: "Forbidden: cannot access this order" });
    }

    return res.json(order);
  }
);

export const getPendingUnassignedOrders = TryCatch(
  async (_req: Request, res: Response) => {
    const orders = await Order.find({
      status: "ready_for_rider",
      riderId: null,
    }).sort({ createdAt: -1 });

    return res.json({ orders });
  }
);

export const assignRiderToOrder = TryCatch(
  async (req: Request, res: Response) => {
    const { orderId, riderId, riderName, riderPhone } = req.body;

    const order = await Order.findOneAndUpdate(
      { _id: orderId, riderId: null, status: "ready_for_rider" },
      { riderId, riderName, riderPhone, status: "rider_assigned" },
      { new: true }
    );

    if (!order) {
      return res.status(400).json({
        message: "Order unavailable or already assigned to another rider",
      });
    }

    try {
      const realtimeUrl = process.env.REALTIME_SERVICE || "http://127.0.0.1:5005";
      const internalKey = process.env.INTERNAL_SERVICE_KEY || "internal_secret_key";
      await axios.post(
        `${realtimeUrl}/api/v1/internal/emit`,
        {
          event: "order:rider_assigned",
          room: `user:${order.userId}`,
          payload: { orderId: order._id, riderName, riderPhone },
        },
        { headers: { "x-internal-key": internalKey } }
      );
      await axios.post(
        `${realtimeUrl}/api/v1/internal/emit`,
        {
          event: "order:rider_assigned",
          room: `restaurant:${order.restaurantId}`,
          payload: { orderId: order._id, riderName, riderPhone },
        },
        { headers: { "x-internal-key": internalKey } }
      );
    } catch {
      // Non-blocking
    }

    return res.json({
      message: "Rider assigned successfully",
      success: true,
      order,
    });
  }
);

export const getCurrentOrderForRider = TryCatch(
  async (req: Request, res: Response) => {
    const { riderId } = req.query;
    if (!riderId) {
      return res.status(400).json({ message: "Rider ID is required" });
    }

    const order = await Order.findOne({
      riderId: String(riderId),
      status: { $nin: ["delivered", "cancelled"] },
    });

    if (!order) {
      return res.status(404).json({ message: "No active delivery order found" });
    }

    return res.json(order);
  }
);

export const updateOrderStatusRider = TryCatch(
  async (req: Request, res: Response) => {
    const { orderId, status } = req.body;
    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const nextStatus =
      status || (order.status === "rider_assigned" ? "picked_up" : "delivered");

    if (!RIDER_ALLOWED_STATUSES.has(nextStatus)) {
      return res.status(400).json({ message: "Invalid rider status update" });
    }
    const allowedNext = ALLOWED_TRANSITIONS[order.status] || [];
    if (!allowedNext.includes(nextStatus)) {
      return res.status(400).json({
        message: `Cannot transition order from "${order.status}" to "${nextStatus}"`,
      });
    }

    order.status = nextStatus;
    if (nextStatus === "delivered" && order.paymentMethod === "cod") {
      order.paymentStatus = "paid";
    }
    await order.save();

    try {
      const realtimeUrl = process.env.REALTIME_SERVICE || "http://127.0.0.1:5005";
      const internalKey = process.env.INTERNAL_SERVICE_KEY || "internal_secret_key";
      await axios.post(
        `${realtimeUrl}/api/v1/internal/emit`,
        {
          event: "order:update",
          room: `user:${order.userId}`,
          payload: { orderId: order._id, status: order.status },
        },
        { headers: { "x-internal-key": internalKey } }
      );
    } catch {
      // Non-blocking
    }

    return res.json({
      message: "Delivery status updated successfully",
      order,
    });
  }
);
