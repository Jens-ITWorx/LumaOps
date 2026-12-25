import type { Device, DeviceState, RGBColor, Scene } from "../api/types";
import { deviceLabel } from "./inventory";

/** One lit object on the light table: a memory stick, a strip, or a small device as a whole. */
export interface TablePart {
  /** `deviceId` or `deviceId:zoneIndex`. */
  id: string;
  deviceId: string;
  label: string;
  /** Index of the first led within the device's own colour list. */
  start: number;
  count: number;
  kind: "stick" | "strip" | "small";
  online: boolean;
  /** Online, rgb and not restricted: LumaOps may write to it. */
  writable: boolean;
  /** Writable and not excluded from commands that address everything at once. */
  global: boolean;
  perLed: boolean;
  /** Hardware effect that picks its own colours; the table cannot know them. */
  effect: string | null;
  /** Memory slot such as "A1", derived from the module's SMBus address. */
  slot?: string | null;
  /** For a strip on a mainboard: the number of the header it is plugged into. */
  header?: number | null;
  /** Drawn outline for small parts that are a recognisable object. */
  art?: "board" | "gamepad" | null;
}

export interface TableLayout {
  sticks: TablePart[];
  sticksLabel: string;
  strips: TablePart[];
  small: TablePart[];
  parts: TablePart[];
}

const STRIP_LEDS = 24;
const BLACK: RGBColor = { red: 0, green: 0, blue: 0 };

export const level = (color: RGBColor): number => Math.max(color.red, color.green, color.blue);
export const isDark = (color: RGBColor): boolean => level(color) < 5;
export const sameColor = (a: RGBColor, b: RGBColor): boolean => a.red === b.red && a.green === b.green && a.blue === b.blue;
export const toCss = (color: RGBColor): string => `rgb(${color.red} ${color.green} ${color.blue})`;

export function scaleTo(color: RGBColor, target: number): RGBColor {
  const top = level(color);
  if (!top) return BLACK;
  const factor = (Math.max(0, Math.min(1, target)) * 255) / top;
  return { red: Math.round(color.red * factor), green: Math.round(color.green * factor), blue: Math.round(color.blue * factor) };
}

/** What burns per led. A single reported colour covers the whole device; hardware brightness counts too. */
export function ledColors(state: DeviceState | undefined, count: number): RGBColor[] {
  const colors = state?.colors ?? [];
  if (state?.power === false || !colors.length) return Array.from({ length: count }, () => BLACK);
  const dim = state?.brightness == null ? 1 : state.brightness / 100;
  const shown = dim >= 1 ? colors : colors.map((color) => scaleTo(color, (level(color) / 255) * dim));
  return Array.from({ length: count }, (_, index) => shown[index % shown.length]!);
}

/** Modes that only hold a colour are not effects: the table itself is that. */
const COLOUR_MODES = new Set(["direct", "static", "custom", "off"]);
const EFFECT_NAMES: Record<string, string> = {
  breathing: "Ademen", rainbow: "Regenboog", "rainbow wave": "Regenbooggolf", "color shift": "Kleurwissel", "colour shift": "Kleurwissel",
  "spectrum cycle": "Kleurencyclus", "color cycle": "Kleurencyclus", flashing: "Knipperen", "color wave": "Kleurgolf", "color pulse": "Kleurpuls",
  strobe: "Stroboscoop", comet: "Komeet", marquee: "Lichtkrant", wave: "Golf", chase: "Achtervolgen", "chase fade": "Achtervolgen",
  "flash and chase": "Flits en volg", "random flicker": "Flikkeren", "starry night": "Sterrennacht", music: "Muziek",
};
export const effectName = (name: string): string => EFFECT_NAMES[name.toLowerCase()] ?? name;
const COLOUR_MODE_NAMES: Record<string, string> = { direct: "Direct, per led", static: "Vaste kleur", custom: "Eigen kleuren", off: "Uit", "mic off": "Microfoon uit" };
/** Any hardware mode in words a person uses: colour modes as what they hold, effects by their Dutch name. */
export const modeName = (name: string): string => COLOUR_MODE_NAMES[name.toLowerCase()] ?? effectName(name);
export const isEffect = (mode: { name: string }): boolean => !COLOUR_MODES.has(mode.name.toLowerCase());

/** The hardware effect a device runs now, by its hardware name; null while it simply holds colours. */
export function runningEffect(device: Device): string | null {
  const { power, colors, mode, mode_index: index } = device.state ?? {};
  if (power === false) return null;
  const name = (device.modes ?? []).find((item) => item.index === index)?.name ?? mode;
  if (!name) return null;
  // Without a mode list only a mode without colours can be told apart from plain colour.
  return (device.modes?.length ? isEffect({ name }) : !colors?.length) ? name : null;
}

/**
 * Corsair and most other RGB memory answer on SMBus 0x58 + their slot number, in the order the board numbers
 * its slots: A1, A2, B1, B2 and so on. Null when the location carries no such address.
 */
export function memorySlot(location: string | null | undefined): string | null {
  const hex = /address\s*0x([0-9a-f]+)/i.exec(location ?? "")?.[1];
  if (!hex) return null;
  const offset = Number.parseInt(hex, 16) - 0x58;
  return offset >= 0 && offset < 8 ? `${String.fromCharCode(65 + Math.floor(offset / 2))}${(offset % 2) + 1}` : null;
}

/** "Aura Addressable 2" is header 2 on the board. */
export function headerNumber(zone: string): number | null {
  const match = /addressable\s*(\d+)/i.exec(zone);
  return match ? Number(match[1]) : null;
}

/** "Aura Addressable 2" is what the header is called; a person sees the second led strip. */
export function zoneLabel(name: string): string {
  const header = headerNumber(name);
  return header != null ? `Ledstrip ${header}` : /^(aura\s+)?mainboard$/i.test(name) ? "Moederbord" : name;
}

export function buildTable(devices: Device[]): TableLayout {
  const visible = devices.filter((device) => !device.hidden && device.led_count > 0);
  const memory = visible.filter((device) => device.device_type === "dram")
    .map((device) => ({ device, slot: memorySlot(device.location) }))
    .sort((a, b) => (a.slot ?? "~").localeCompare(b.slot ?? "~"));
  const zoned = visible.filter((device) => device.device_type !== "dram" && (device.zones ?? []).filter((zone) => zone.led_count > 0).length > 1 && device.led_count > STRIP_LEDS);
  const base = (device: Device) => {
    const writable = device.online && device.capabilities?.rgb && !device.read_only && !device.blocked && device.owner !== "unmanaged";
    return { deviceId: device.id, online: device.online, writable: Boolean(writable), global: Boolean(writable && !device.exclude_global), perLed: Boolean(device.capabilities?.per_led), effect: runningEffect(device) };
  };

  const sticks = memory.map(({ device, slot }, index): TablePart => ({ ...base(device), id: device.id, label: device.alias || (slot ? `Geheugen ${slot}` : `Geheugenmodule ${index + 1}`), start: 0, count: device.led_count, kind: "stick", slot }));
  const smallArt = (device: Device, zone?: string) => device.device_type === "gamepad" ? "gamepad" as const : device.device_type === "motherboard" && (!zone || /mainboard/i.test(zone)) ? "board" as const : null;
  const rest = visible.filter((device) => device.device_type !== "dram").flatMap((device): TablePart[] => {
    if (!zoned.includes(device)) return [{ ...base(device), id: device.id, label: deviceLabel(device), start: 0, count: device.led_count, kind: device.led_count >= STRIP_LEDS ? "strip" : "small", art: device.led_count >= STRIP_LEDS ? null : smallArt(device) }];
    let next = 0;
    return device.zones.flatMap((zone) => {
      const start = zone.start_index ?? next;
      next = start + zone.led_count;
      if (zone.led_count < 1) return [];
      return [{ ...base(device), id: `${device.id}:${zone.index}`, label: zoned.length > 1 ? `${deviceLabel(device)}, ${zoneLabel(zone.name)}` : zoneLabel(zone.name), start, count: zone.led_count, kind: zone.led_count >= STRIP_LEDS ? "strip" as const : "small" as const, header: device.device_type === "motherboard" ? headerNumber(zone.name) : null, art: zone.led_count >= STRIP_LEDS ? null : smallArt(device, zone.name) }];
    });
  });

  const names = new Set(memory.map(({ device }) => device.name));
  const strips = rest.filter((part) => part.kind === "strip");
  const small = rest.filter((part) => part.kind === "small");
  return { sticks, sticksLabel: names.size === 1 ? [...names][0]!.replace(/\s+SL\b.*$/i, "").replace(/\s+DDR\d.*$/i, "") : "Geheugen", strips, small, parts: [...sticks, ...strips, ...small] };
}

/** What a scene will light, per part of the table. Parts it does not touch stay dark. */
export function sceneColors(scene: Scene | undefined, layout: TableLayout, devices: Device[]): Map<string, RGBColor[]> {
  const states = new Map((scene?.items ?? []).filter((item) => item.target_type === "device").map((item) => [item.target_id, item.state]));
  return new Map(layout.parts.map((part) => {
    const total = devices.find((device) => device.id === part.deviceId)?.led_count ?? 0;
    return [part.id, ledColors(states.get(part.deviceId), total).slice(part.start, part.start + part.count)];
  }));
}

/* ---------- spectrum ---------- */

const STOPS: Array<[number, string]> = [
  [0, "ffb45e"], [0.05, "ffe3c2"], [0.1, "ffffff"], [0.15, "dbe8ff"], [0.151, "ff1f1f"], [0.26, "ff9a00"], [0.33, "ffee00"],
  [0.45, "37e000"], [0.57, "00dfc8"], [0.69, "0a7cff"], [0.78, "4b2bff"], [0.88, "c41cff"], [1, "ff1c6b"],
];
const stops = STOPS.map(([at, hex]) => [at, [0, 2, 4].map((index) => Number.parseInt(hex.slice(index, index + 2), 16))] as const);

/** Full-strength colour at 0..1: whites from warm to cool first, then the hues. */
export function spectrumAt(position: number): RGBColor {
  const x = Math.max(0, Math.min(1, position));
  const index = Math.max(1, stops.findIndex(([at]) => x <= at));
  const [from, a] = stops[index - 1]!;
  const [to, b] = stops[index]!;
  const mix = (channel: number) => Math.round(a[channel]! + (b[channel]! - a[channel]!) * ((x - from) / (to - from)));
  return { red: mix(0), green: mix(1), blue: mix(2) };
}

/** Closest spot on the spectrum for a colour, ignoring its brightness. */
export function spectrumPosition(color: RGBColor): number {
  const full = scaleTo(color, 1);
  let best = 0;
  let distance = Infinity;
  for (let step = 0; step <= 400; step += 1) {
    const item = spectrumAt(step / 400);
    const value = (item.red - full.red) ** 2 + (item.green - full.green) ** 2 + (item.blue - full.blue) ** 2;
    if (value < distance) { distance = value; best = step / 400; }
  }
  return best;
}
