import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { usePresence } from "../lib/presence";
import { Button } from "./ui";

export interface InspectorContent {
  /** Stable id of the inspected thing, used to highlight the selected row/node. */
  id: string;
  title: string;
  body: ReactNode;
}

interface InspectorValue {
  current: InspectorContent | null;
  open: (content: InspectorContent) => void;
  close: () => void;
}

const InspectorContext = createContext<InspectorValue>({ current: null, open: () => undefined, close: () => undefined });

export function InspectorProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<InspectorContent | null>(null);
  const location = useLocation();
  const close = useCallback(() => setCurrent(null), []);
  // A different page means a different context: never leave a stale inspector open.
  useEffect(() => { setCurrent(null); }, [location.pathname]);
  const value = useMemo(() => ({ current, open: setCurrent, close }), [close, current]);
  return <InspectorContext.Provider value={value}>{children}</InspectorContext.Provider>;
}

export function useInspector(): InspectorValue {
  return useContext(InspectorContext);
}

/** The fixed right-hand slot. It takes its own column; it never floats over content. */
export function InspectorSlot() {
  const { current: live, close } = useInspector();
  const { shown: current, leaving } = usePresence(live, 180);
  if (!current) return null;
  return (
    <aside className={leaving ? "inspector inspector--leaving" : "inspector"} aria-label={`Inspector: ${current.title}`} aria-hidden={leaving || undefined}>
      <header className="inspector__head">
        <div>
          <h2>{current.title}</h2>
        </div>
        <Button variant="ghost" onClick={close}>Sluiten</Button>
      </header>
      <div className="inspector__body">{current.body}</div>
    </aside>
  );
}
