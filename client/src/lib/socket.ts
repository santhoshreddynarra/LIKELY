import { io, type Socket } from "socket.io-client";

let socketInstance: Socket | null = null;

export function getRealtimeSocket(): Socket {
  if (!socketInstance) {
    const socketUrl = import.meta.env.VITE_SOCKET_URL || undefined;
    socketInstance = io(socketUrl, {
      autoConnect: false,
      withCredentials: true,
      transports: ["websocket", "polling"]
    });
  }
  return socketInstance;
}
