import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

export function useRealtimeUpdates(): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    const events = new EventSource("/api/v1/events");
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["system"] });
      void queryClient.invalidateQueries({ queryKey: ["devices"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
    };
    events.addEventListener("inventory.updated", refresh);
    events.addEventListener("command.completed", refresh);
    events.onerror = () => {
      // EventSource reconnects automatically. REST remains fully functional.
    };
    return () => events.close();
  }, [queryClient]);
}

