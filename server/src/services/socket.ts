import type { Server as HttpServer } from "node:http";
import type { NotificationSummary } from "@likely/shared";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { getEnv, isCorsOriginAllowed } from "../config/env";
import { getLogger } from "../config/logger";
import { verifySessionToken } from "./authToken";

let ioInstance: SocketIOServer | null = null;

function parseCookiesHeader(rawCookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!rawCookieHeader) return cookies;

  for (const part of rawCookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(value);
      } catch {
        cookies[key] = value;
      }
    }
  }
  return cookies;
}

export function getUserRoomName(userId: string): string {
  return `user:${userId}`;
}

export function initializeSocketServer(httpServer: HttpServer): SocketIOServer {
  if (ioInstance) {
    return ioInstance;
  }

  const env = getEnv();
  const logger = getLogger();

  const socketOrigins = Array.from(
    new Set([
      ...env.SOCKET_CORS_ORIGIN.split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter(Boolean),
      ...env.corsOriginsList
    ])
  );

  ioInstance = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || isCorsOriginAllowed(origin, socketOrigins, env.NODE_ENV)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin "${origin}" is not allowed by Socket CORS policy`));
      },
      methods: ["GET", "POST"],
      credentials: true
    }
  });

  ioInstance.use((socket: Socket, next) => {
    try {
      const cookies = parseCookiesHeader(socket.handshake.headers.cookie);
      const token = cookies[env.AUTH_COOKIE_NAME];
      if (token) {
        const claims = verifySessionToken(token);
        socket.data.userId = claims.sub;
      }
    } catch {
      // Allow public health/welcome sockets without joining private user rooms
      socket.data.userId = undefined;
    }
    next();
  });

  ioInstance.on("connection", (socket) => {
    const userId = socket.data.userId as string | undefined;
    if (userId) {
      void socket.join(getUserRoomName(userId));
    }

    logger.debug(
      { socketId: socket.id, authenticated: Boolean(userId) },
      "Socket.IO client connected"
    );

    socket.emit("system:welcome", {
      service: "likely-realtime",
      status: "connected",
      authenticated: Boolean(userId),
      timestamp: new Date().toISOString()
    });

    socket.on(
      "ping:health",
      (ack?: (payload: { ok: boolean; timestamp: string }) => void) => {
        if (typeof ack === "function") {
          ack({ ok: true, timestamp: new Date().toISOString() });
        }
      }
    );

    socket.on("disconnect", (reason) => {
      logger.debug({ socketId: socket.id, reason }, "Socket.IO client disconnected");
    });
  });

  return ioInstance;
}

export function emitNotificationToUser(
  userId: string,
  payload: {
    notification: NotificationSummary;
    unreadCount: number;
  }
): boolean {
  if (!ioInstance) {
    return false;
  }

  const room = getUserRoomName(userId);
  ioInstance.to(room).emit("notification:new", payload.notification);
  ioInstance.to(room).emit("notifications:unread_count", {
    unreadCount: payload.unreadCount
  });
  return true;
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
