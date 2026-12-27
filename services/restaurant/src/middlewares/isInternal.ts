import crypto from "crypto";
import { Request, Response, NextFunction } from "express";

export const isInternalService = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const incomingKey = req.headers["x-internal-key"];
  const expectedKey = process.env.INTERNAL_SERVICE_KEY || "internal_secret_key";

  if (typeof incomingKey !== "string" || !incomingKey) {
    res.status(403).json({ message: "Forbidden: missing internal key" });
    return;
  }

  const a = Buffer.from(incomingKey, "utf8");
  const b = Buffer.from(expectedKey, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(403).json({ message: "Forbidden: invalid internal key" });
    return;
  }

  next();
};
