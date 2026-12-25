import { memo, useId, type ReactNode } from "react";
import type { Device, RGBColor } from "../api/types";
import { headerNumber, isDark, ledColors, memorySlot, toCss } from "../lib/table";

/** Drawn outlines of the hardware kinds LumaOps knows, with their leds where they really sit. */
export type ArtKind = "dimm" | "memory" | "board" | "gamepad";

export function artKind(device: Pick<Device, "device_type">): ArtKind | null {
  switch (device.device_type) {
    case "dram": return "dimm";
    case "motherboard": return "board";
    case "gamepad": return "gamepad";
    default: return null;
  }
}

interface Light { key: string; shape: "rect" | "circle"; x: number; y: number; w: number; h: number; color: RGBColor | undefined }

/** Lit leds glow onto the outline; dark ones stay visible as points. */
function Lights({ lights, glow }: { lights: Light[]; glow: string }) {
  const lit = lights.filter((light) => light.color && !isDark(light.color));
  const draw = (light: Light, glowing: boolean) => {
    const fill = light.color && !isDark(light.color) ? toCss(light.color) : glowing ? "transparent" : "var(--dot)";
    // The glow is wider than the led itself, so even a thin led lights the outline around it.
    const grow = glowing ? 4 : 0;
    return light.shape === "circle"
      ? <circle key={light.key} cx={light.x} cy={light.y} r={light.w / 2 + grow} fill={fill} />
      : <rect key={light.key} x={light.x - grow} y={light.y - grow} width={light.w + grow * 2} height={light.h + grow * 2} rx={Math.min(light.w, light.h) / 2 + grow} fill={fill} />;
  };
  return <>
    {lit.length ? <g filter={`url(#${glow})`} className="art__glow">{lit.map((light) => draw(light, true))}</g> : null}
    <g>{lights.map((light) => draw(light, false))}</g>
  </>;
}

function Frame({ box, label, children }: { box: string; label: string; children: (glow: string) => ReactNode }) {
  const glow = `art-glow-${useId().replace(/[^a-z0-9]/gi, "")}`;
  return (
    <svg className="art" viewBox={box} role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
      <defs><filter id={glow} x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6" /></filter></defs>
      {children(glow)}
    </svg>
  );
}

/** Spread a colour list over `count` positions. */
const spread = (colors: RGBColor[], count: number): Array<RGBColor | undefined> =>
  Array.from({ length: count }, (_, index) => colors.length ? colors[Math.floor(((index + 0.5) * colors.length) / count)] : undefined);

/** One memory module seen from the front: heat spreader, light bar on top, contacts below. */
function Dimm({ colors }: { colors: RGBColor[] }) {
  const leds = spread(colors, 10);
  return (
    <Frame box="0 0 240 72" label="Geheugenmodule">
      {(glow) => <>
        <path className="art__body" d="M8 20h224v36H8z" />
        <path className="art__line" d="M20 32h200M20 44h200" />
        <path className="art__pcb" d="M12 56h112v9H12zM132 56h96v9h-96z" />
        <path className="art__pins" d="M16 59v4M22 59v4M28 59v4M34 59v4M40 59v4M46 59v4M52 59v4M58 59v4M64 59v4M70 59v4M76 59v4M82 59v4M88 59v4M94 59v4M100 59v4M106 59v4M112 59v4M118 59v4M136 59v4M142 59v4M148 59v4M154 59v4M160 59v4M166 59v4M172 59v4M178 59v4M184 59v4M190 59v4M196 59v4M202 59v4M208 59v4M214 59v4M220 59v4" />
        <rect className="art__diffuser" x="10" y="8" width="220" height="12" rx="6" />
        <Lights glow={glow} lights={leds.map((color, index) => ({ key: `l${index}`, shape: "rect", x: 13 + index * 21.4, y: 10, w: 18, h: 8, color }))} />
      </>}
    </Frame>
  );
}

/** Modules from above, standing in their slots: light bar on top, a latch at each end of the slot. */
function Memory({ modules, slots }: { modules: RGBColor[][]; slots: Array<string | null> }) {
  const width = 240;
  const step = width / Math.max(modules.length, 1);
  return (
    <Frame box={`0 0 ${width} 112`} label={`${modules.length} geheugenmodules`}>
      {(glow) => <>
        {modules.map((colors, index) => {
          const x = step * index + step / 2 - 9;
          return <g key={index}>
            <rect className="art__part" x={x + 3} y="2" width="12" height="92" rx="3" />
            <rect className="art__pcb" x={x + 2} y="2" width="14" height="5" rx="1.5" />
            <rect className="art__pcb" x={x + 2} y="89" width="14" height="5" rx="1.5" />
            <rect className="art__body" x={x} y="10" width="18" height="76" rx="5" />
            <rect className="art__diffuser" x={x + 3} y="13" width="12" height="70" rx="6" />
            <Lights glow={glow} lights={spread(colors, 10).map((color, led) => ({ key: `m${index}l${led}`, shape: "rect", x: x + 5, y: 15.5 + led * 6.6, w: 8, h: 5, color }))} />
            {slots[index] ? <text className="art__text" x={x + 9} y="108" textAnchor="middle">{slots[index]}</text> : null}
          </g>;
        })}
      </>}
    </Frame>
  );
}

export interface BoardHeader { number: number | null; colors: RGBColor[] }

/**
 * A mainboard from above: socket, the memory in its slots, expansion slots, the lit I/O cover and the
 * numbered led headers. Given the modules and strips, it lights them with the same colours as the table.
 */
function Board({ colors, headers, modules }: { colors: RGBColor[]; headers?: BoardHeader[]; modules?: RGBColor[][] }) {
  const slots = [0, 1, 2, 3];
  return (
    <Frame box="0 0 200 128" label="Moederbord">
      {(glow) => <>
        <rect className="art__body" x="4" y="4" width="192" height="120" rx="6" />
        <rect className="art__part" x="12" y="10" width="28" height="58" rx="4" />
        <rect className="art__part" x="58" y="16" width="38" height="38" rx="3" />
        <rect className="art__line" x="66" y="24" width="22" height="22" rx="2" />
        {slots.map((slot) => {
          const x = 110 + slot * 12;
          const module = modules?.[slot];
          return <g key={slot}>
            <rect className="art__part" x={x} y="8" width="8" height="70" rx="2" />
            <rect className="art__pcb" x={x - 0.5} y="8" width="9" height="3" rx="1" />
            <rect className="art__pcb" x={x - 0.5} y="75" width="9" height="3" rx="1" />
            {module ? <Lights glow={glow} lights={spread(module, 10).map((color, led): Light => ({ key: `r${slot}l${led}`, shape: "rect", x: x + 2, y: 13 + led * 6.1, w: 4, h: 4.6, color }))} /> : null}
          </g>;
        })}
        <rect className="art__part" x="14" y="82" width="128" height="7" rx="2" />
        <rect className="art__part" x="14" y="96" width="128" height="5" rx="2" />
        <rect className="art__part" x="160" y="82" width="28" height="22" rx="4" />
        <Lights glow={glow} lights={spread(colors, 6).map((color, index) => ({ key: `b${index}`, shape: "rect", x: 32, y: 13 + index * 9, w: 5, h: 8, color }))} />
        {headers?.map((header, index) => {
          const color = header.colors.find((item) => !isDark(item));
          const x = 22 + index * (130 / Math.max(headers.length, 1));
          return <g key={index}>
            <rect className="art__pcb" x={x} y="112" width="18" height="7" rx="1.5" />
            <Lights glow={glow} lights={[{ key: `h${index}`, shape: "rect", x: x + 3, y: 114, w: 12, h: 3, color }]} />
            {header.number != null ? <text className="art__text art__text--header" x={x + 26} y="119">{header.number}</text> : null}
          </g>;
        })}
      </>}
    </Frame>
  );
}

/** A two-handed controller: light bar beside the touch pad, player leds below it. */
function Gamepad({ colors }: { colors: RGBColor[] }) {
  const bar = colors[0];
  return (
    <Frame box="0 0 200 124" label="Controller">
      {(glow) => <>
        <path className="art__body" d="M46 22C70 12 84 18 100 18s30-6 54 4c22 9 34 44 38 78 2 16-8 22-18 20-9-2-15-10-21-20-6-9-11-14-24-14H73c-13 0-18 5-24 14-6 10-12 18-21 20-10 2-20-4-18-20 4-34 16-69 36-78z" />
        <rect className="art__part" x="72" y="24" width="56" height="32" rx="6" />
        <circle className="art__part" cx="76" cy="76" r="10" />
        <circle className="art__part" cx="124" cy="76" r="10" />
        <path className="art__line" d="M40 50h16M48 42v16" />
        {[[152, 41], [161, 50], [152, 59], [143, 50]].map(([x, y]) => <circle key={`${x}${y}`} className="art__line" cx={x} cy={y} r="3.4" />)}
        <Lights glow={glow} lights={[
          { key: "left", shape: "rect", x: 64, y: 26, w: 3.5, h: 28, color: bar },
          { key: "right", shape: "rect", x: 132.5, y: 26, w: 3.5, h: 28, color: bar },
          ...spread(colors.slice(1), 5).map((color, index): Light => ({ key: `p${index}`, shape: "rect", x: 86 + index * 6, y: 61, w: 4, h: 2.5, color })),
        ]} />
      </>}
    </Frame>
  );
}

interface DeviceArtProps { kind: ArtKind; colors: RGBColor[]; headers?: BoardHeader[]; modules?: RGBColor[][]; slots?: Array<string | null>; className?: string; dim?: boolean }

export const DeviceArt = memo(function DeviceArt({ kind, colors, headers, modules, slots, className, dim }: DeviceArtProps) {
  return (
    <span className={["device-art", `device-art--${kind}`, dim && "device-art--dim", className].filter(Boolean).join(" ")}>
      {kind === "dimm" ? <Dimm colors={colors} />
        : kind === "memory" ? <Memory modules={modules ?? []} slots={slots ?? []} />
        : kind === "board" ? <Board colors={colors} headers={headers} modules={modules} />
        : <Gamepad colors={colors} />}
    </span>
  );
});

/** The art for a whole device from its reported state: the board shows its own leds and what each header drives. */
export function DeviceArtFor({ device, className, memory }: { device: Device; className?: string; memory?: Device[] }) {
  const kind = artKind(device);
  if (!kind) return null;
  const colors = ledColors(device.online ? device.state : undefined, device.led_count || 1);
  if (kind !== "board") return <DeviceArt kind={kind} colors={colors} className={className} dim={!device.online} />;
  const zones = (device.zones ?? []).filter((zone) => zone.led_count > 0);
  let next = 0;
  const parts = zones.map((zone) => {
    const start = zone.start_index ?? next;
    next = start + zone.led_count;
    return { name: zone.name, colors: colors.slice(start, start + zone.led_count) };
  });
  const own = parts.find((part) => /mainboard/i.test(part.name)) ?? parts[0];
  return <DeviceArt kind="board" colors={own?.colors ?? colors} headers={parts.filter((part) => part !== own).map((part) => ({ number: headerNumber(part.name), colors: part.colors }))} modules={memory?.length ? memoryModules(memory).modules : undefined} className={className} dim={!device.online} />;
}


/** Modules in slot order, each with its own light: for a memory group as a whole. */
export function memoryModules(devices: Device[]): { modules: RGBColor[][]; slots: Array<string | null> } {
  const sorted = devices.map((device) => ({ slot: memorySlot(device.location), colors: ledColors(device.online ? device.state : undefined, device.led_count) }))
    .sort((a, b) => (a.slot ?? "~").localeCompare(b.slot ?? "~"));
  return { modules: sorted.map((item) => item.colors), slots: sorted.map((item) => item.slot) };
}

