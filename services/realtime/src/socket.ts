import { Server } from "socket.io";
import http from "http";
import jwt from "jsonwebtoken";

let io: Server;

export const initSocket = (server: http.Server) => {
  io = new Server(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;

      if (!token) {
        return next();
      }

      const secret = process.env.JWT_SECRET || process.env.JWT_SEC || "your_jwt_secret_key";
      const decoded = jwt.verify(token, secret) as any;

      if (decoded && decoded.user) {
        socket.data.user = decoded.user;
      }

      next();
    } catch (error) {
      console.log("Socket token auth warning:", error);
      next();
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user;

    if (user) {
      const userId = user._id;
      socket.join(`user:${userId}`);

      if (user.restaurantId) {
        socket.join(`restaurant:${user.restaurantId}`);
      }

      if (user.role === "rider") {
        socket.join("riders");
      }

      console.log(`Socket user joined rooms for: ${userId} (role: ${user.role})`);
    }

    socket.on("join", (room: string) => {
      if (!room || typeof room !== "string" || !user) return;
      // Only allow users to join their own authorized rooms
      const allowed =
        room === `user:${user._id}` ||
        (user.restaurantId && room === `restaurant:${user.restaurantId}`) ||
        (user.role === "rider" && room === "riders");
      if (!allowed && user.role !== "admin") {
        return;
      }
      socket.join(room);
    });

    socket.on("leave", (room: string) => {
      if (room) {
        socket.leave(room);
        console.log(`Socket left room: ${room}`);
      }
    });

    socket.on("rider:location", (payload: { userId?: string; latitude?: number; longitude?: number }) => {
      if (!user || user.role !== "rider") return;
      const { userId, latitude, longitude } = payload || {};
      if (
        typeof userId !== "string" ||
        !userId ||
        typeof latitude !== "number" ||
        typeof longitude !== "number" ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
      ) {
        return;
      }
      io.to(`user:${userId}`).emit("rider:location", { latitude, longitude });
    });

    socket.on("disconnect", () => {
      console.log("Socket client disconnected");
    });
  });

  return io;
};

export const getIO = () => {
  if (!io) {
    throw new Error("Socket.io not initialized");
  }
  return io;
};
