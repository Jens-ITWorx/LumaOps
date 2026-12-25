import { useState, type CSSProperties, type ReactNode } from "react";
import type { Device, RGBColor } from "../api/types";
import { isDark, isEffect, sameColor, toCss, type TablePart } from "../lib/table";
import { cn, colorToHex, hexToColor } from "../lib/utils";

/** Colours people reach for, at full strength. Whites first: most light in a room is white. */
export const PRESETS: Array<{ name: string; color: RGBColor }> = [
  { name: "Kaarslicht", color: { red: 255, green: 120, blue: 30 } },
  { name: "Warm wit", color: { red: 255, green: 180, blue: 107 } },
  { name: "Wit", color: { red: 255, green: 255, blue: 255 } },
  { name: "Koel wit", color: { red: 200, green: 222, blue: 255 } },
  { name: "Rood", color: { red: 255, green: 24, blue: 24 } },
  { name: "Oranje", color: { red: 255, green: 110, blue: 0 } },
  { name: "Geel", color: { red: 255, green: 214, blue: 0 } },
  { name: "Groen", color: { red: 40, green: 224, blue: 0 } },
  { name: "Mint", color: { red: 0, green: 224, blue: 150 } },
  { name: "Cyaan", color: { red: 0, green: 210, blue: 255 } },
  { name: "Blauw", color: { red: 10, green: 90, blue: 255 } },
  { name: "Indigo", color: { red: 75, green: 43, blue: 255 } },
  { name: "Paars", color: { red: 162, green: 28, blue: 255 } },
  { name: "Roze", color: { red: 255, green: 28, blue: 155 } },
];

const RECENT_KEY = "lumaops.recent";
const RECENT_MAX = 7;

function readRecent(): RGBColor[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((item: unknown): item is RGBColor => typeof (item as RGBColor | null)?.red === "number").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

/** The last few own colours, so a colour chosen once is one click away the next time. */
export function useRecentColors() {
  const [recent, setRecent] = useState(readRecent);
  const remember = (color: RGBColor) => {
    if (isDark(color) || PRESETS.some((preset) => sameColor(preset.color, color))) return;
    const next = [color, ...recent.filter((item) => !sameColor(item, color))].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    setRecent(next);
  };
  return { recent, remember };
}

export function Swatches({ current, recent, disabled, onPick }: { current: RGBColor | null; recent: RGBColor[]; disabled: boolean; onPick: (color: RGBColor, exact: boolean) => void }) {
  const swatch = (color: RGBColor, name: string, exact: boolean) => (
    <button key={`${name}-${colorToHex(color)}`} type="button" className="swatch" style={{ "--c": toCss(color) } as CSSProperties} aria-label={name} title={name} aria-pressed={Boolean(current && sameColor(current, color))} disabled={disabled} onClick={() => onPick(color, exact)} />
  );
  return (
    <>
      <div className="swatches" role="group" aria-label="Kleuren">{PRESETS.map((preset) => swatch(preset.color, preset.name, false))}</div>
      {recent.length ? <div className="swatches swatches--recent" role="group" aria-label="Laatst gebruikt">{recent.map((color) => swatch(color, `Laatst gebruikt ${colorToHex(color).toUpperCase()}`, true))}</div> : null}
    </>
  );
}

/** Exact colour: a picker and the hex code, for when a preset is close but not right. */
export function ExactColor({ value, disabled, onPick }: { value: RGBColor | null; disabled: boolean; onPick: (color: RGBColor) => void }) {
  const hex = value ? colorToHex(value).toUpperCase() : "";
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? hex;
  const submit = () => {
    const clean = `#${(text ?? "").replace(/[^0-9a-f]/gi, "").slice(0, 6)}`;
    setText(null);
    if (/^#[0-9a-f]{6}$/i.test(clean) && clean.toUpperCase() !== hex) onPick(hexToColor(clean));
  };
  return (
    <div className="exact">
      <label className="exact__pick" style={{ "--c": value ? toCss(value) : "transparent" } as CSSProperties} title="Eigen kleur kiezen">
        <input type="color" aria-label="Eigen kleur kiezen" value={value ? colorToHex(value) : "#ffffff"} disabled={disabled} onChange={(event) => onPick(hexToColor(event.target.value))} />
      </label>
      <input className="input exact__hex" aria-label="Kleurcode" placeholder="#" spellCheck={false} maxLength={7} value={shown} disabled={disabled}
        onChange={(event) => setText(event.target.value)} onBlur={submit} onKeyDown={(event) => { if (event.key === "Enter") submit(); if (event.key === "Escape") setText(null); }} />
    </div>
  );
}

export { effectName, isEffect } from "../lib/table";

/** Effects every chosen device can run, by their hardware name. */
export function sharedEffects(devices: Device[]): string[] {
  if (!devices.length) return [];
  const lists = devices.map((device) => (device.modes ?? []).filter(isEffect).map((mode) => mode.name));
  return lists[0]!.filter((name) => lists.every((list) => list.includes(name)));
}

export function PanelSection({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("panel__section", className)} aria-label={title}>
      <div className="panel__head"><h3>{title}</h3>{aside}</div>
      {children}
    </section>
  );
}

/** One chip per part of the table, with the light it shows now. */
export function PartChip({ label, title, colors, pressed, disabled, onClick }: { label: string; title?: string; colors: RGBColor[]; pressed: boolean; disabled?: boolean; onClick: () => void }) {
  const lit = colors.filter((color) => !isDark(color));
  const sample = lit.length ? [lit[0]!, lit[Math.floor(lit.length / 2)]!, lit[lit.length - 1]!] : [];
  return (
    <button type="button" className="chip" aria-pressed={pressed} disabled={disabled} title={title} onClick={onClick}>
      <i className={cn("chip__light", !sample.length && "chip__light--off")} style={sample.length ? { background: `linear-gradient(90deg, ${sample.map(toCss).join(", ")})` } : undefined} aria-hidden />
      {label}
    </button>
  );
}

export const partsOf = (parts: TablePart[], devices: Device[]): Device[] => {
  const ids = new Set(parts.map((part) => part.deviceId));
  return devices.filter((device) => ids.has(device.id));
};
