import { useEffect } from "react";
import type { NotificationSummary } from "@likely/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/Toast";
import { useOptionalAuth } from "@/features/auth/AuthContext";
import { getRealtimeSocket } from "@/lib/socket";

export function NotificationsRealtimeBridge() {
  const auth = useOptionalAuth();
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const isAuthenticated = Boolean(auth?.isAuthenticated && auth.user);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    const socket = getRealtimeSocket();

    const handleNewNotification = (payload: NotificationSummary) => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["recommended-matches"] });
      notify({
        title: payload.title || "New matching opportunity",
        description: payload.body,
        variant: "info"
      });
    };

    const handleUnreadUpdate = () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    };

    socket.on("notification:new", handleNewNotification);
    socket.on("notifications:unread_count", handleUnreadUpdate);

    if (!socket.connected) {
      socket.connect();
    }

    return () => {
      socket.off("notification:new", handleNewNotification);
      socket.off("notifications:unread_count", handleUnreadUpdate);
      if (socket.connected) {
        socket.disconnect();
      }
    };
  }, [isAuthenticated, queryClient, notify]);

  return null;
}
