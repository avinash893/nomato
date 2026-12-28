import { Request, Response } from "express";
import axios from "axios";
import { razorpay } from "../config/razorpay";
import { verifyRazorpaySignature } from "../config/verifyRazorpay";

export const createRazorpayOrder = async (req: Request, res: Response) => {
  try {
    const { orderId } = req.body;
    if (!orderId) {
      return res.status(400).json({ message: "Order ID is required" });
    }

    const restaurantServiceUrl = process.env.RESTAURANT_SERVICE || "http://127.0.0.1:5001";
    const internalKey = process.env.INTERNAL_SERVICE_KEY || "internal_secret_key";

    const { data } = await axios.get(
      `${restaurantServiceUrl}/api/order/payment/${orderId}`,
      {
        headers: { "x-internal-key": internalKey },
        timeout: 6000,
      }
    );

    const hasLiveRazorpay = Boolean(
      process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
    );

    if (hasLiveRazorpay) {
      const razorpayOrder = await razorpay.orders.create({
        amount: Math.round(data.amount * 100),
        currency: "INR",
        receipt: String(orderId),
      });
      return res.json({
        razorpayOrderId: razorpayOrder.id,
        key: process.env.RAZORPAY_KEY_ID,
        amount: data.amount,
        mock: false,
      });
    }

    if (process.env.NODE_ENV === "production") {
      return res.status(503).json({
        message: "Payment gateway is not configured in production",
      });
    }

    return res.json({
      razorpayOrderId: `order_mock_${Date.now()}`,
      key: "rzp_test_mock",
      amount: data.amount,
      mock: true,
    });
  } catch (error: any) {
    console.error("createRazorpayOrder error:", error?.response?.data || error?.message);
    return res.status(error?.response?.status || 500).json({
      message: error.response?.data?.message || "Failed to create payment order",
    });
  }
};

export const verifyRazorpayPayment = async (req: Request, res: Response) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      orderId,
    } = req.body;

    if (!orderId) {
      return res.status(400).json({ message: "Order ID is required" });
    }

    const isValid = verifyRazorpaySignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    );

    if (!isValid) {
      return res.status(400).json({
        message: "Payment verification failed: Invalid signature",
      });
    }

    const restaurantServiceUrl = process.env.RESTAURANT_SERVICE || "http://127.0.0.1:5001";
    const internalKey = process.env.INTERNAL_SERVICE_KEY || "internal_secret_key";

    // Propagate failure so payment is never acknowledged while order remains unpaid!
    await axios.post(
      `${restaurantServiceUrl}/api/order/payment-success`,
      {
        orderId,
        paymentId: razorpay_payment_id,
        provider: "razorpay",
      },
      {
        headers: { "x-internal-key": internalKey },
        timeout: 6000,
      }
    );

    return res.json({
      message: "Payment verified successfully",
      success: true,
    });
  } catch (error: any) {
    console.error("verifyRazorpayPayment error:", error?.response?.data || error?.message);
    return res.status(502).json({
      message:
        error?.response?.data?.message ||
        "Payment verified but failed to confirm order status. Please contact support.",
    });
  }
};
