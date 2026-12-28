import express from "express";
import { isAuth } from "../middlewares/isAuth";
import {
  createReview,
  getOrderReview,
  getRestaurantReviews,
} from "../controllers/review";

const router = express.Router();

router.post("/", isAuth, createReview);
router.get("/restaurant/:restaurantId", getRestaurantReviews);
router.get("/order/:orderId", isAuth, getOrderReview);

export default router;
