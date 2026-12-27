import express, { Request, Response } from "express";
import crypto from "crypto";
import { getIO } from "../socket";

const router = express.Router();

router.post("/emit", (req: Request, res: Response) => {
  const incomingKey = req.headers["x-internal-key"];
  const expectedKey = process.env.INTERNAL_SERVICE_KEY || "internal_secret_key";

  if (typeof incomingKey !== "string" || !incomingKey) {
    return res.status(403).json({ message: "Forbidden" });
  }
  const a = Buffer.from(incomingKey, "utf8");
  const b = Buffer.from(expectedKey, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ message: "Forbidden" });
  }

  const { event, room, payload } = req.body;
  if (!event || !room) {
    return res.status(400).json({ message: "event and room are required" });
  }

  try {
    const io = getIO();
    console.log(`📶 Emitting event "${event}" to room "${room}"`);
    io.to(room).emit(event, payload ?? {});
    return res.json({ success: true });
  } catch (error: any) {
    console.error("Socket emit error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
});

export default router;
