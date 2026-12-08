import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, X, XCircle } from "lucide-react";
import { IconButton } from "./ui";

interface ToastItem { id: string; message: string; tone: "success" | "danger" }
interface ToastValue { notify: (message: string, tone?: ToastItem["tone"]) => void }
const ToastContext = createContext<ToastValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const dismiss = useCallback((id: string) => setItems((current) => current.filter((item) => item.id !== id)), []);
  const value = useMemo<ToastValue>(() => ({ notify: (message, tone = "success") => {
    const id = crypto.randomUUID();
    setItems((current) => [...current.slice(-3), { id, message, tone }]);
    window.setTimeout(() => dismiss(id), 4500);
  } }), [dismiss]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((item) => <div key={item.id} className={`toast toast--${item.tone}`}>
          {item.tone === "success" ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
          <span>{item.message}</span>
          <IconButton label="Sluiten" onClick={() => dismiss(item.id)}><X size={15} /></IconButton>
        </div>)}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast moet binnen ToastProvider gebruikt worden");
  return value;
}

