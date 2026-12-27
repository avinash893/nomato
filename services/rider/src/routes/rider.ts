import express, { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { isAuth } from "../middlewares/isAuth";
import {
  acceptOrder,
  addRiderProfile,
  broadcastOrderToRiders,
  fetchMyCurrentOrder,
  fetchMyProfile,
  getAvailablePendingOrders,
  toggleRiderAvailablity,
  updateOrderStatus,
} from "../controllers/rider";
import uploadFile from "../middlewares/multer";

const router = express.Router();

const isInternalService = (req: Request, res: Response, next: NextFunction): void => {
  const incomingKey = req.headers["x-internal-key"];
  const expectedKey = process.env.INTERNAL_SERVICE_KEY || "internal_secret_key";
  if (typeof incomingKey !== "string" || !incomingKey) {
    res.status(403).json({ message: "Forbidden" });
    return;
  }
  const a = Buffer.from(incomingKey, "utf8");
  const b = Buffer.from(expectedKey, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(403).json({ message: "Forbidden" });
    return;
  }
  next();
};

router.post("/new", isAuth, uploadFile, addRiderProfile);
router.get("/myprofile", isAuth, fetchMyProfile);
router.patch("/toggle", isAuth, toggleRiderAvailablity);
router.post("/accept/:orderId", isAuth, acceptOrder);
router.get("/order/current", isAuth, fetchMyCurrentOrder);
router.get("/order/pending", isAuth, getAvailablePendingOrders);
router.post("/broadcast-order", isInternalService, broadcastOrderToRiders);
router.put("/order/update/:orderId", isAuth, updateOrderStatus);

export default router;
