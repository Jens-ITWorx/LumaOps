import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface Preferences {
  /** Ambient motion: glow drift, breathing live dots and relation pulses. Off pauses every loop. */
  motion: boolean;
  setMotion: (value: boolean) => void;
  /** High-contrast presentation mode: larger type, stronger hairlines, no ambient glow. */
  presentation: boolean;
  setPresentation: (value: boolean) => void;
}

const PreferencesContext = createContext<Preferences | null>(null);

function initialMotion(): boolean {
  const saved = localStorage.getItem("lumaops.motion");
  if (saved === "on") return true;
  if (saved === "off") return false;
  return !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [motion, setMotionState] = useState(initialMotion);
  const [presentation, setPresentationState] = useState(() => localStorage.getItem("lumaops.presentation") === "on");

  useEffect(() => {
    document.documentElement.dataset.motion = motion ? "on" : "off";
  }, [motion]);
  useEffect(() => {
    document.documentElement.dataset.presentation = presentation ? "on" : "off";
  }, [presentation]);

  const value = useMemo<Preferences>(() => ({
    motion,
    presentation,
    setMotion: (next) => { localStorage.setItem("lumaops.motion", next ? "on" : "off"); setMotionState(next); },
    setPresentation: (next) => { localStorage.setItem("lumaops.presentation", next ? "on" : "off"); setPresentationState(next); },
  }), [motion, presentation]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): Preferences {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error("usePreferences moet binnen PreferencesProvider gebruikt worden");
  return value;
}
