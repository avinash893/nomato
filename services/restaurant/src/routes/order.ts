import express from "express";
import { isAuth, isSeller } from "../middlewares/isAuth";
import { isInternalService } from "../middlewares/isInternal";
import {
  assignRiderToOrder,
  cancelMyOrder,
  createOrder,
  fetchOrderForPayment,
  fetchRestaurantOrders,
  fetchSingleOrder,
  getCurrentOrderForRider,
  getMyOrders,
  getPendingUnassignedOrders,
  handlePaymentSuccess,
  updateOrderStatus,
  updateOrderStatusRider,
} from "../controllers/order";

const router = express.Router();

router.get("/myorder", isAuth, getMyOrders);
router.post("/new", isAuth, createOrder);
router.post("/:id/cancel", isAuth, cancelMyOrder);
// Internal microservice-only endpoints
router.post("/payment-success", isInternalService, handlePaymentSuccess);
router.get("/payment/:id", isInternalService, fetchOrderForPayment);
router.get("/pending/unassigned", isInternalService, getPendingUnassignedOrders);
router.put("/assign/rider", isInternalService, assignRiderToOrder);
router.get("/current/rider", isInternalService, getCurrentOrderForRider);
router.put("/update/status/rider", isInternalService, updateOrderStatusRider);

router.get(
  "/restaurant/:restaurantId",
  isAuth,
  isSeller,
  fetchRestaurantOrders
);
router.put("/:orderId", isAuth, isSeller, updateOrderStatus);
router.get("/:id", isAuth, fetchSingleOrder);

export default router;
