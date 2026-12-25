import { memo, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { RGBColor } from "../api/types";
import { effectName, isDark, toCss, type TableLayout, type TablePart } from "../lib/table";
import { cn } from "../lib/utils";
import { DeviceArt } from "./DeviceArt";

const MAX_CELLS = 160;
const HAZE = 12;

/** Sample a colour list down to what the screen can show, without inventing in-between colours. */
function sample(colors: RGBColor[], size: number): RGBColor[] {
  if (colors.length <= size) return colors;
  return Array.from({ length: size }, (_, index) => colors[Math.floor(((index + 0.5) * colors.length) / size)]!);
}

const cell = (color: RGBColor, index: number) => ({ "--n": index, ...(isDark(color) ? {} : { "--c": toCss(color) }) }) as CSSProperties;

/** Leds as light: one cell per led, with their haze spilling onto the table. */
export const Leds = memo(function Leds({ colors, vertical = false, haze = true }: { colors: RGBColor[]; vertical?: boolean; haze?: boolean }) {
  const cells = sample(colors, MAX_CELLS);
  return (
    <span className={cn("leds", vertical && "leds--v", cells.length > 20 && "leds--dense", colors.every(isDark) && "leds--dark")} style={{ "--step": cells.length > 20 ? "4ms" : "34ms" } as CSSProperties} aria-hidden>
      {haze ? <span className="leds__haze">{sample(colors, HAZE).map((color, index, list) => <i key={index} style={cell(color, (index * cells.length) / list.length)} />)}</span> : null}
      <span className="leds__tube"><span className="leds__cells">{cells.map((color, index) => <i key={index} style={cell(color, index)} />)}</span></span>
    </span>
  );
});

interface LightTableProps {
  layout: TableLayout;
  colors: Map<string, RGBColor[]>;
  /** Part ids that are selected; empty means everything. */
  selected: string[];
  /** A part id, "sticks" for all memory at once, or null for the bare table. `add` keeps what was chosen. */
  onSelect: (id: string | null, add?: boolean) => void;
  onPaint: (part: TablePart, from: number, to: number) => void;
  onPaintEnd: () => void;
}

interface Drag { part: TablePart; x: number; y: number; moved: boolean; add: boolean; last: { id: string; index: number } | null }

/** Every led of this installation, in proportion. Click to choose, drag across leds to paint. */
export function LightTable({ layout, colors, selected, onSelect, onPaint, onPaintEnd }: LightTableProps) {
  const drag = useRef<Drag | null>(null);
  const byId = new Map(layout.parts.map((part) => [part.id, part]));

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    const part = byId.get(event.target.closest<HTMLElement>("[data-part]")?.dataset.part ?? "");
    drag.current = part ? { part, x: event.clientX, y: event.clientY, moved: false, add: event.shiftKey || event.ctrlKey || event.metaKey, last: null } : null;
    if (!part && !event.target.closest("button")) onSelect(null);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 6) return;
    const starting = !current.moved;
    if (starting) { current.moved = true; event.currentTarget.setPointerCapture?.(event.pointerId); }
    const element = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-part]");
    const part = byId.get(element?.dataset.part ?? "");
    if (!element || !part) { current.last = null; return; }
    if (!part.writable) return;
    const box = element.getBoundingClientRect();
    const indexAt = (x: number, y: number) => Math.max(0, Math.min(part.count - 1, Math.floor((part.kind === "stick" ? (y - box.top) / box.height : (x - box.left) / box.width) * part.count)));
    const index = indexAt(event.clientX, event.clientY);
    // The stroke starts where the pointer went down, not where it was first recognised as a drag.
    const from = starting && part === current.part ? indexAt(current.x, current.y) : current.last?.id === part.id ? current.last.index : index;
    current.last = { id: part.id, index };
    const width = part.count > 20 ? Math.round(part.count / 40) : 0;
    if (part.perLed) onPaint(part, Math.max(0, Math.min(from, index) - width), Math.min(part.count - 1, Math.max(from, index) + width));
    else onPaint(part, 0, part.count - 1);
  };

  const end = (cancelled: boolean) => {
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    if (current.moved) onPaintEnd();
    else if (!cancelled) onSelect(current.part.id, current.add);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLElement) || !event.target.dataset.part || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    onSelect(event.target.dataset.part, event.shiftKey || event.ctrlKey || event.metaKey);
  };

  const led = (part: TablePart) => {
    const list = colors.get(part.id) ?? [];
    return (
      <div key={part.id} role="button" tabIndex={0} data-part={part.id} aria-pressed={selected.includes(part.id)} aria-label={`${part.label}, ${caption(part, list)}`} className={cn("part__leds", `part__leds--${part.kind}`, part.art && "part__leds--art", selected.includes(part.id) && "part__leds--selected", part.effect && "part__leds--effect")}>
        {part.header != null ? <span className="part__plug" aria-hidden>{part.header}</span> : null}
        {part.art ? <DeviceArt kind={part.art} colors={list} dim={!part.online} headers={part.art === "board" ? layout.strips.filter((strip) => strip.deviceId === part.deviceId).map((strip) => ({ number: strip.header ?? null, colors: colors.get(strip.id) ?? [] })) : undefined} modules={part.art === "board" && boards === 1 ? layout.sticks.map((stick) => colors.get(stick.id) ?? []) : undefined} /> : <Leds colors={list} vertical={part.kind === "stick"} />}
      </div>
    );
  };

  const block = (part: TablePart) => (
    <div className="part" key={part.id}>
      <button type="button" className="part__caption" onClick={(event) => onSelect(part.id, event.shiftKey || event.ctrlKey || event.metaKey)} tabIndex={-1}>
        <span>{part.label}</span><em data-quiet={/^\d+ leds$/.test(caption(part, colors.get(part.id) ?? [])) || undefined}>{caption(part, colors.get(part.id) ?? [])}</em>
      </button>
      {led(part)}
    </div>
  );

  const pending = layout.sticks.filter((part) => !part.online).length;
  // With one mainboard in the installation, the memory on the table is the memory in its slots.
  const boards = new Set(layout.small.filter((part) => part.art === "board").map((part) => part.deviceId)).size;
  return (
    <div className={cn("table", !layout.sticks.length && "table--plain")} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => end(false)} onPointerCancel={() => end(true)} onKeyDown={onKeyDown}>
      {layout.sticks.length ? (
        <div className="part part--memory">
          <button type="button" className="part__caption" title={layout.sticksLabel} onClick={(event) => onSelect("sticks", event.shiftKey || event.ctrlKey || event.metaKey)}>
            <span>Geheugen</span>
            <em data-quiet={!pending && layout.sticks.some((part) => !(colors.get(part.id) ?? []).every(isDark)) || undefined}>{pending ? `${pending} niet aangesloten` : layout.sticks.every((part) => (colors.get(part.id) ?? []).every(isDark)) ? "uit" : `${layout.sticks.reduce((sum, part) => sum + part.count, 0)} leds`}</em>
          </button>
          <div className="sticks">{layout.sticks.map((part) => (
            <div className="stick" key={part.id}>
              <div className="stick__socket"><i className="stick__latch" /><i className="stick__latch stick__latch--end" />{led(part)}</div>
              <span className="stick__slot" title={part.slot ? `Slot ${part.slot}, afgeleid van het SMBus-adres` : undefined}>{part.slot ?? ""}</span>
            </div>
          ))}</div>
        </div>
      ) : null}
      <div className="board">
        {layout.strips.map(block)}
        {layout.small.length ? <div className="board__small">{layout.small.map(block)}</div> : null}
      </div>
    </div>
  );
}

function caption(part: TablePart, colors: RGBColor[]): string {
  if (!part.online) return "niet aangesloten";
  if (part.effect) return `effect ${effectName(part.effect).toLowerCase()}`;
  if (!part.writable) return "alleen kijken";
  const lit = colors.filter((color) => !isDark(color)).length;
  return lit === 0 ? "uit" : lit < part.count ? `${lit} van ${part.count} leds` : `${part.count} leds`;
}

/** The same table as a picture: used to recognise a scene by its light. */
export function TableMini({ layout, colors }: { layout: TableLayout; colors: Map<string, RGBColor[]> }) {
  const bar = (part: TablePart) => {
    const list = sample(colors.get(part.id) ?? [], part.kind === "stick" ? 10 : 32);
    const paint = list.map((color) => (isDark(color) ? "var(--off)" : toCss(color)));
    return <i key={part.id} style={{ background: paint.length > 1 ? `linear-gradient(${part.kind === "stick" ? 180 : 90}deg, ${paint.join(", ")})` : paint[0] }} />;
  };
  return (
    <span className={cn("mini", !layout.sticks.length && "mini--plain")} aria-hidden>
      {layout.sticks.length ? <span className="mini__sticks">{layout.sticks.map(bar)}</span> : null}
      <span className="mini__board">
        {layout.strips.map(bar)}
        {layout.small.length ? <span className="mini__small">{layout.small.map(bar)}</span> : null}
      </span>
    </span>
  );
}
