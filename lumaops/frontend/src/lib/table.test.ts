import { describe, expect, it } from "vitest";
import type { Device } from "../api/types";
import { buildTable, ledColors, memorySlot, spectrumAt, spectrumPosition } from "./table";

const violet = { red: 115, green: 87, blue: 255 };

function device(patch: Partial<Device>): Device {
  return { id: "d", name: "Apparaat", alias: null, device_type: "light", led_count: 10, online: true, hidden: false, read_only: false, blocked: false, exclude_global: false, owner: "openrgb", zones: [], state: {}, capabilities: { rgb: true, per_led: true }, ...patch } as Device;
}

const board = device({ id: "mb", device_type: "motherboard", name: "ASUS", led_count: 246, zones: [
  { index: 0, name: "Aura Mainboard", type: 1, led_count: 6, leds_min: 6, leds_max: 6 },
  { index: 1, name: "Aura Addressable 1", type: 1, led_count: 120, leds_min: 0, leds_max: 120 },
  { index: 2, name: "Aura Addressable 2", type: 1, led_count: 120, leds_min: 0, leds_max: 120 },
] });

describe("buildTable", () => {
  it("lays memory out as sticks and zones as strips with the right led offsets", () => {
    const table = buildTable([device({ id: "r1", device_type: "dram", name: "Corsair Vengeance RGB Pro SL DDR4" }), board]);
    expect(table.sticks.map((part) => part.id)).toEqual(["r1"]);
    expect(table.sticksLabel).toBe("Corsair Vengeance RGB Pro");
    expect(table.strips.map((part) => [part.label, part.start, part.count])).toEqual([["Ledstrip 1", 6, 120], ["Ledstrip 2", 126, 120]]);
    expect(table.small.map((part) => part.label)).toEqual(["Moederbord"]);
  });

  it("names memory by its slot, in slot order, and draws small known objects", () => {
    const stick = (id: string, address: string) => device({ id, device_type: "dram", location: `I2C: SMBus I801 adapter at efa0 (/dev/i2c-0), address ${address}` });
    const pad = device({ id: "pad", device_type: "gamepad", led_count: 6 });
    const table = buildTable([stick("b", "0x5A"), stick("a", "0x58"), stick("c", "0x5B"), board, pad]);
    expect(table.sticks.map((part) => [part.id, part.slot, part.label])).toEqual([["a", "A1", "Geheugen A1"], ["b", "B1", "Geheugen B1"], ["c", "B2", "Geheugen B2"]]);
    expect(table.small.map((part) => [part.id, part.art])).toEqual([["mb:0", "board"], ["pad", "gamepad"]]);
    expect(table.strips.every((part) => !part.art)).toBe(true);
    expect([memorySlot("address 0x59"), memorySlot("HID: /dev/hidraw0"), memorySlot("address 0x50")]).toEqual(["A2", null, null]);
  });

  it("leaves hidden devices off the table and never marks restricted ones as writable", () => {
    const table = buildTable([device({ id: "a", hidden: true }), device({ id: "b", read_only: true }), device({ id: "c", online: false }), device({ id: "e", exclude_global: true })]);
    expect(table.parts.map((part) => [part.id, part.writable, part.global])).toEqual([["b", false, false], ["c", false, false], ["e", true, false]]);
  });
});

describe("ledColors", () => {
  it("spreads one reported colour over every led and applies hardware brightness", () => {
    expect(ledColors({ power: true, colors: [violet] }, 3)).toEqual([violet, violet, violet]);
    expect(ledColors({ power: true, brightness: 50, colors: [{ red: 200, green: 0, blue: 0 }] }, 1)).toEqual([{ red: 100, green: 0, blue: 0 }]);
    expect(ledColors({ power: false, colors: [violet] }, 1)).toEqual([{ red: 0, green: 0, blue: 0 }]);
  });
});

it("finds a spectrum colour back at its own position, also when dimmed", () => {
  const color = spectrumAt(0.4);
  expect(spectrumPosition({ red: Math.round(color.red / 2), green: Math.round(color.green / 2), blue: Math.round(color.blue / 2) })).toBeCloseTo(0.4, 1);
});
