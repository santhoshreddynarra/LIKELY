import { io, type Socket } from "socket.io-client";

let socketInstance: Socket | null = null;

function resolveSocketUrl(): string | undefined {
  const explicit = import.meta.env.VITE_SOCKET_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const apiEnv = (
    import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL
  )?.trim();
  if (apiEnv && !import.meta.env.DEV) {
    try {
      return new URL(apiEnv).origin;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function getRealtimeSocket(): Socket {
  if (!socketInstance) {
    const socketUrl = resolveSocketUrl();
    socketInstance = io(socketUrl, {
      autoConnect: false,
      withCredentials: true,
      transports: ["websocket", "polling"]
    });
  }
  return socketInstance;
}
