import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DevicesPage } from "./DevicesPage";
import { jsonResponse, renderApp, requestUrl } from "../test/render";

const devices = {
  items: [
    {
      id: "device-1", connector_id: "openrgb-mock", external_id: "one", fingerprint: "one", source: "mock", owner: "openrgb",
      name: "Aurora Mainboard", alias: null, vendor: "LumaOps Lab", model: "Virtual RGB", serial: "MOCK-1", location: "mock://one",
      ip_address: null, firmware_version: "1.0", controller_index: 0, capabilities: { power: true, restore: true, rgb: true, brightness: true,
      color_temperature: false, effect: true, speed: true, direction: false, multiple_colors: true, per_zone: true, per_segment: false,
      per_led: true, profiles: true, readable_state: true, max_leds: 12, min_brightness: 0, max_brightness: 100, min_speed: 1, max_speed: 10 },
      state: { power: true, brightness: 70, colors: [{ red: 86, green: 96, blue: 255 }], mode: "Static" }, zones: [], modes: [], led_count: 12,
      online: true, hidden: false, favorite: true, exclude_global: false, read_only: false, blocked: false, experimental: false, room_id: null,
      error_status: null, last_detected_at: "2026-07-14T12:00:00Z", last_command_at: null,
    },
  ], total: 1, limit: 500, offset: 0,
};

describe("DevicesPage", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", vi.fn().mockImplementation(() => ({
      matches: false,
      media: "",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })));
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => Promise.resolve(
      jsonResponse(requestUrl(input).endsWith("/device-groups") ? [] : devices),
    )));
  });
  it("shows and filters normalized inventory", async () => {
    renderApp(<DevicesPage />, "/devices");
    expect(await screen.findByText("Aurora Mainboard")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Apparaten zoeken"), "niet-bestaand");
    expect(screen.getByText("Geen apparaten in deze selectie")).toBeInTheDocument();
  });

  it("shows identical RAM modules as one grouped device", async () => {
    const module = { ...devices.items[0], device_type: "dram", name: "Corsair Vengeance RGB Pro SL DDR4", vendor: "Corsair", model: "Corsair DRAM RGB Device", metadata: {}, favorite: false, led_count: 10 };
    const modules = [0, 1, 2, 3].map((index) => ({ ...module, id: `ram-${index}`, external_id: `ram-${index}`, fingerprint: `ram-${index}`, controller_index: index }));
    const group = {
      id: "dram-family", kind: "device-family", device_type: "dram", connector_id: "openrgb-local",
      name: module.name, vendor: module.vendor, model: module.model, online: true, online_count: 4, module_count: 4,
      led_count: 40, capabilities: module.capabilities, state: module.state, modes: [], mixed: false, devices: modules,
    };
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => Promise.resolve(
      jsonResponse(requestUrl(input).endsWith("/device-groups") ? [group] : { items: modules, total: 4, limit: 500, offset: 0 }),
    )));

    renderApp(<DevicesPage />, "/devices");
    expect(await screen.findByText("Corsair Vengeance RGB Pro SL DDR4")).toBeInTheDocument();
    expect(screen.getByText("4 modules · 40 leds")).toBeInTheDocument();
    expect(screen.getByText("gegroepeerd RAM-apparaat", { exact: false })).toBeInTheDocument();
    expect(screen.queryByText("RAM-module 1", { exact: false })).not.toBeInTheDocument();
  });
});
