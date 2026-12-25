import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { mutationId } from "../api/client";

interface ToastItem { id: string; message: string; tone: "success" | "danger" }
interface ToastValue { notify: (message: string, tone?: ToastItem["tone"]) => void }

const ToastContext = createContext<ToastValue | null>(null);

/** Short spoken feedback under the header, clear of the table and its controls. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Set<number>());
  useEffect(() => { const pending = timers.current; return () => { pending.forEach((timer) => window.clearTimeout(timer)); pending.clear(); }; }, []);
  const dismiss = useCallback((id: string) => setItems((current) => current.filter((item) => item.id !== id)), []);
  const value = useMemo<ToastValue>(() => ({ notify: (message, tone = "success") => {
    const id = mutationId(); // works on plain http too, where crypto.randomUUID does not exist
    setItems((current) => [...current.slice(-2), { id, message, tone }]);
    const timer = window.setTimeout(() => { timers.current.delete(timer); dismiss(id); }, tone === "danger" ? 9000 : 3500);
    timers.current.add(timer);
  } }), [dismiss]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((item) => <button type="button" key={item.id} className={`toast toast--${item.tone}`} title="Sluiten" onClick={() => dismiss(item.id)}>{item.message}</button>)}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast moet binnen ToastProvider gebruikt worden");
  return value;
}
