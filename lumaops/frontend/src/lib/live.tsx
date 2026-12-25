import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";

/** Single EventSource for the whole shell; invalidates the shared queries so every view stays in step. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const events = new EventSource("/api/v1/events");
    // A scene over N devices emits N completions: coalesce them into one refresh wave.
    let timer: number | undefined;
    const refresh = () => {
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        for (const key of ["system", "devices", "device", "device-groups", "commands", "activity"]) void queryClient.invalidateQueries({ queryKey: [key] });
      }, 350);
    };
    events.addEventListener("command.completed", refresh);
    events.addEventListener("inventory.updated", refresh);
    return () => { events.close(); if (timer !== undefined) window.clearTimeout(timer); };
  }, [queryClient]);
  return children;
}

/** Re-render every `interval` ms so relative times and pulse windows stay honest. */
export function useNow(interval = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), interval);
    return () => window.clearInterval(timer);
  }, [interval]);
  return now;
}
