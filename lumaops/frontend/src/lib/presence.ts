import { useEffect, useRef, useState } from "react";

/**
 * Keeps something mounted for `ms` after it should disappear, so it can animate out.
 * Returns the value to render (the last non-null one while leaving) and whether it is leaving.
 * With motion off the CSS durations are zero, so the short delay is invisible.
 */
export function usePresence<T>(value: T | null | false, ms = 200): { shown: T | null; leaving: boolean } {
  const [shown, setShown] = useState<T | null>(value || null);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (value) {
      setShown(value);
      setLeaving(false);
      return;
    }
    setLeaving(true);
    timer.current = window.setTimeout(() => { setShown(null); setLeaving(false); }, ms);
    return () => window.clearTimeout(timer.current);
  }, [value, ms]);

  return { shown: value || shown, leaving: !value && leaving };
}
