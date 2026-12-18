import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { getEnv } from "../config/env";
import { getLogger } from "../config/logger";

let ioInstance: SocketIOServer | null = null;

export function initializeSocketServer(httpServer: HttpServer): SocketIOServer {
  if (ioInstance) {
    return ioInstance;
  }

  const env = getEnv();
  const logger = getLogger();

  ioInstance = new SocketIOServer(httpServer, {
    cors: {
      origin: env.SOCKET_CORS_ORIGIN.split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
      methods: ["GET", "POST"],
      credentials: true
    }
  });

  ioInstance.on("connection", (socket) => {
    logger.debug({ socketId: socket.id }, "Socket.IO client connected");

    socket.emit("system:welcome", {
      service: "likely-realtime",
      status: "connected",
      timestamp: new Date().toISOString()
    });

    socket.on("ping:health", (ack?: (payload: { ok: boolean; timestamp: string }) => void) => {
      if (typeof ack === "function") {
        ack({ ok: true, timestamp: new Date().toISOString() });
      }
    });

    socket.on("disconnect", (reason) => {
      logger.debug({ socketId: socket.id, reason }, "Socket.IO client disconnected");
    });
  });

  return ioInstance;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export async function closeSocketServer(): Promise<void> {
  if (ioInstance) {
    await new Promise<void>((resolve) => {
      ioInstance?.close(() => resolve());
    });
    ioInstance = null;
  }
}
