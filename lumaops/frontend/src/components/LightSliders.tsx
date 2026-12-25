import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { RGBColor } from "../api/types";
import { scaleTo, spectrumAt, toCss } from "../lib/table";

interface SliderProps {
  disabled: boolean;
  onChange: (value: number) => void;
  /** The gesture is finished: this is the moment to send it to the hardware. */
  onCommit: () => void;
}

function useSlide(value: number, { disabled, onChange, onCommit }: SliderProps) {
  const active = useRef(false);
  const at = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onChange(Math.max(0, Math.min(1, (event.clientX - box.left) / Math.max(1, box.width))));
  };
  return {
    role: "slider",
    tabIndex: disabled ? -1 : 0,
    "aria-disabled": disabled || undefined,
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    "aria-valuenow": Math.round(value * 100),
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => { if (disabled) return; active.current = true; event.currentTarget.setPointerCapture?.(event.pointerId); at(event); },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => { if (active.current) at(event); },
    onPointerUp: () => { if (active.current) { active.current = false; onCommit(); } },
    onPointerCancel: () => { if (active.current) { active.current = false; onCommit(); } },
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      const step = event.shiftKey ? 0.1 : 0.01;
      const next = { ArrowLeft: value - step, ArrowDown: value - step, ArrowRight: value + step, ArrowUp: value + step, Home: 0, End: 1 }[event.key];
      if (disabled || next === undefined) return;
      event.preventDefault();
      onChange(Math.max(0, Math.min(1, next)));
    },
    onKeyUp: (event: KeyboardEvent<HTMLDivElement>) => { if (!disabled && /^(Arrow|Home|End)/.test(event.key)) onCommit(); },
  } as const;
}

/** Whites from warm to cool, then every hue. No handle while the chosen leds differ. */
export function Spectrum({ position, known, ...props }: SliderProps & { position: number; known: boolean }) {
  return <div className="slider slider--color" aria-label="Kleur" aria-valuetext={known ? undefined : "verschillend"} {...useSlide(position, props)}>{known ? <i style={{ left: `${position * 100}%`, "--at": toCss(spectrumAt(position)) } as CSSProperties} /> : null}</div>;
}

/** Brightness, from unlit to the light itself at full strength. */
export function Dimmer({ value, known, color, ...props }: SliderProps & { value: number; known: boolean; color: RGBColor | null }) {
  const full = color ? toCss(scaleTo(color, 1)) : "var(--ink)";
  return <div className="slider slider--level" style={{ "--full": full } as CSSProperties} aria-label="Helderheid" aria-valuetext={known ? `${Math.round(value * 100)}%` : "verschillend"} {...useSlide(value, props)}>{known ? <i style={{ left: `${value * 100}%`, "--at": color ? toCss(color) : "var(--ink)" } as CSSProperties} /> : null}</div>;
}

/** Effect speed, from slow to fast, in the range the hardware reports. */
export function Pace({ value, ...props }: SliderProps & { value: number }) {
  return <div className="slider slider--pace" aria-label="Snelheid" aria-valuetext={value < 0.34 ? "rustig" : value < 0.67 ? "gemiddeld" : "snel"} {...useSlide(value, props)}><i style={{ left: `${value * 100}%` }} /></div>;
}
