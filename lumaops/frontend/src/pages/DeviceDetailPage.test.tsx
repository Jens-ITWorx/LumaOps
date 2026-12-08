import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { focusManager } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Route, Routes } from "react-router-dom";
import { DeviceDetailPage } from "./DeviceDetailPage";
import { jsonResponse, renderApp, requestJson, requestUrl } from "../test/render";

const device = {
  id: "device-1", connector_id: "openrgb", external_id: "asus", fingerprint: "asus", source: "openrgb", device_type: "motherboard", owner: "openrgb",
  name: "ASUS Aura Mainboard", alias: null, vendor: "ASUS", model: "Aura", serial: null, location: "HID: /dev/hidraw0",
  ip_address: null, firmware_version: null, controller_index: 0,
  capabilities: { power: true, restore: true, rgb: true, brightness: false, color_temperature: false, effect: true, speed: false,
    direction: false, multiple_colors: true, per_zone: true, per_segment: false, per_led: true, profiles: false, readable_state: true,
    max_leds: 126, min_brightness: 0, max_brightness: 100, min_speed: null, max_speed: null },
  state: { power: true, colors: [{ red: 32, green: 64, blue: 128 }], mode: "Direct", mode_index: 0 },
  zones: [
    { index: 0, name: "Aura Mainboard", type: 1, led_count: 6, leds_min: 6, leds_max: 6 },
    { index: 1, name: "Aura Addressable 1", type: 1, led_count: 0, leds_min: 0, leds_max: 120 },
  ],
  modes: [
    { index: 0, name: "Direct", flags: 32, speed_min: null, speed_max: null, brightness: false, colors_min: 0, colors_max: 0 },
    { index: 1, name: "Off", flags: 256, speed_min: null, speed_max: null, brightness: false, colors_min: 0, colors_max: 0 },
    { index: 2, name: "Static", flags: 320, speed_min: null, speed_max: null, brightness: false, colors_min: 1, colors_max: 1 },
  ], metadata: {}, led_count: 6, online: true, hidden: false, favorite: false, exclude_global: false,
  read_only: false, blocked: false, experimental: false, room_id: null, tags: [], error_status: null,
  last_detected_at: "2026-07-15T02:00:00Z", last_command_at: null,
};

const ramDevice = {
  ...device,
  id: "ram-1",
  device_type: "dram",
  external_id: "corsair-ram",
  fingerprint: "corsair-ram",
  name: "Corsair Vengeance RGB Pro SL DDR4",
  vendor: "Corsair",
  model: "Corsair DRAM RGB Device",
  location: "I2C: /dev/i2c-0, address 0x58",
  capabilities: { ...device.capabilities, brightness: true, speed: true, direction: true, max_leds: 10 },
  state: { power: false, brightness: null, colors: Array.from({ length: 10 }, () => ({ red: 0, green: 0, blue: 0 })), mode: "Direct", mode_index: 0 },
  zones: [{ index: 0, name: "Corsair DRAM", type: 1, led_count: 10, leds_min: 10, leds_max: 10 }],
  modes: [
    { index: 0, name: "Direct", flags: 32, speed_min: null, speed_max: null, brightness: false, colors_min: 0, colors_max: 0 },
    { index: 1, name: "Custom", flags: 544, speed_min: null, speed_max: null, brightness: false, colors_min: 0, colors_max: 0 },
    { index: 2, name: "Color Pulse", flags: 721, speed_min: 0, speed_max: 2, brightness: true, colors_min: 2, colors_max: 2 },
    { index: 5, name: "Color Wave", flags: 727, speed_min: 0, speed_max: 2, brightness: true, colors_min: 2, colors_max: 2 },
    { index: 9, name: "Rainbow", flags: 513, speed_min: 0, speed_max: 2, brightness: false, colors_min: 0, colors_max: 0 },
  ],
  led_count: 10,
};

describe("DeviceDetailPage", () => {
  beforeEach(() => {
    vi.mocked(window.matchMedia).mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (requestUrl(input).endsWith("/zones/1/state") && init?.method === "POST") {
        return Promise.resolve(jsonResponse({ id: "zone-command", status: "succeeded", zone_index: 1, led_count: 120 }));
      }
      return Promise.resolve(jsonResponse(device));
    }));
  });

  it("uses every addressable LED without asking for a count", async () => {
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/devices/:deviceId" element={<DeviceDetailPage />} /></Routes>, "/devices/device-1");
    const input = await screen.findByRole("textbox", { name: "Hoofdkleur voor Aura Addressable 1" });
    await user.clear(input);
    await user.type(input, "#336699");
    expect(screen.queryByText(/Aantal leds voor/)).not.toBeInTheDocument();
    expect(screen.getByText("Alle 120 leds")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Alleen Aura Addressable 1 toepassen" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledWith(
      "/api/v1/devices/device-1/zones/1/state",
      expect.objectContaining({ method: "POST" }),
    ));
    const zoneCall = vi.mocked(fetch).mock.calls.find(([input]) => requestUrl(input).endsWith("/zones/1/state"));
    expect(requestJson(zoneCall?.[1])).toEqual({
      state: { power: true, colors: [{ red: 51, green: 102, blue: 153 }] },
    });
  });

  it("applies an individual rainbow pattern to an addressable fan header", async () => {
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/devices/:deviceId" element={<DeviceDetailPage />} /></Routes>, "/devices/device-1");

    await user.selectOptions(await screen.findByRole("combobox", { name: "Modus voor Aura Addressable 1" }), "rainbow");
    await user.click(screen.getByRole("button", { name: "Alleen Aura Addressable 1 toepassen" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledWith(
      "/api/v1/devices/device-1/zones/1/state",
      expect.objectContaining({ method: "POST" }),
    ));
    const zoneCall = vi.mocked(fetch).mock.calls.find(([input]) => requestUrl(input).endsWith("/zones/1/state"));
    const body = requestJson(zoneCall?.[1]) as { state: { colors: unknown[] } };
    expect(body.state.colors).toHaveLength(120);
    expect(new Set(body.state.colors.map((color) => JSON.stringify(color))).size).toBeGreaterThan(6);
  });

  it("keeps Direct as a hardware mode when no color is changed", async () => {
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/devices/:deviceId" element={<DeviceDetailPage />} /></Routes>, "/devices/device-1");

    await screen.findByRole("combobox", { name: "Effectmodus" });
    await user.click(screen.getByRole("button", { name: "Instellingen toepassen" }));

    const stateCall = await waitFor(() => {
      const call = vi.mocked(fetch).mock.calls.find(([input]) => requestUrl(input).endsWith("/state"));
      expect(call).toBeDefined();
      return call;
    });
    expect(requestJson(stateCall?.[1])).toEqual({
      state: { power: true, mode_index: 0, colors: [{ red: 32, green: 64, blue: 128 }] },
    });
  });

  it("keeps a RAM color stable and omits unsupported brightness", async () => {
    let currentRam: unknown = ramDevice;
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (requestUrl(input).endsWith("/state") && init?.method === "POST") {
        currentRam = {
          ...ramDevice,
          last_command_at: "2026-07-16T00:00:01Z",
          state: {
            power: true,
            brightness: null,
            colors: Array.from({ length: 10 }, () => ({ red: 136, green: 68, blue: 204 })),
            mode: "Custom",
            mode_index: 1,
          },
        };
        return Promise.resolve(jsonResponse({ id: "command-1", status: "succeeded" }));
      }
      return Promise.resolve(jsonResponse(currentRam));
    }));
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/devices/:deviceId" element={<DeviceDetailPage />} /></Routes>, "/devices/ram-1");

    const colorInput = await screen.findByRole("textbox", { name: "Kleur 1" });
    expect(screen.queryByText(/Helderheid/)).not.toBeInTheDocument();
    await user.clear(colorInput);
    await user.type(colorInput, "#8844cc");
    expect(screen.getByRole("combobox", { name: "Effectmodus" })).toHaveValue("1");

    const readsBeforeRefetch = vi.mocked(fetch).mock.calls.filter(
      ([input, init]) => requestUrl(input).endsWith("/ram-1") && !init?.method,
    ).length;
    currentRam = { ...ramDevice, last_command_at: "2026-07-16T00:00:00Z" };
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(
      ([input, init]) => requestUrl(input).endsWith("/ram-1") && !init?.method,
    ).length).toBeGreaterThan(readsBeforeRefetch));
    expect(colorInput).toHaveValue("#8844CC");

    await user.click(screen.getByRole("button", { name: "Instellingen toepassen" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledWith(
      "/api/v1/devices/ram-1/state",
      expect.objectContaining({ method: "POST" }),
    ));
    const stateCall = vi.mocked(fetch).mock.calls.find(([input]) => requestUrl(input).endsWith("/state"));
    expect(requestJson(stateCall?.[1])).toEqual({
      state: { power: true, colors: [{ red: 136, green: 68, blue: 204 }], mode_index: 1 },
    });
    await waitFor(() => expect(colorInput).toHaveValue("#8844CC"));
    focusManager.setFocused(undefined);
  });

  it("sends every parameter required by a two-color RAM effect", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(ramDevice)));
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/devices/:deviceId" element={<DeviceDetailPage />} /></Routes>, "/devices/ram-1");

    await user.selectOptions(await screen.findByRole("combobox", { name: "Effectmodus" }), "5");
    const firstColor = screen.getByRole("textbox", { name: "Kleur 1" });
    const secondColor = screen.getByRole("textbox", { name: "Kleur 2" });
    await user.clear(firstColor);
    await user.type(firstColor, "#112233");
    await user.clear(secondColor);
    await user.type(secondColor, "#aabbcc");
    fireEvent.change(screen.getByLabelText("Helderheid"), { target: { value: "75" } });
    fireEvent.change(screen.getByLabelText("Snelheid"), { target: { value: "2" } });
    await user.selectOptions(screen.getByRole("combobox", { name: "Richting" }), "1");
    await user.click(screen.getByRole("button", { name: "Instellingen toepassen" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledWith(
      "/api/v1/devices/ram-1/state",
      expect.objectContaining({ method: "POST" }),
    ));
    const stateCall = vi.mocked(fetch).mock.calls.find(([input]) => requestUrl(input).endsWith("/state"));
    expect(requestJson(stateCall?.[1])).toEqual({
      state: {
        power: true,
        mode_index: 5,
        colors: [{ red: 17, green: 34, blue: 51 }, { red: 170, green: 187, blue: 204 }],
        brightness: 75,
        speed: 2,
        direction: 1,
      },
    });
  });

  it("does not overwrite a self-colored hardware effect with a static color", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(ramDevice)));
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/devices/:deviceId" element={<DeviceDetailPage />} /></Routes>, "/devices/ram-1");

    await user.selectOptions(await screen.findByRole("combobox", { name: "Effectmodus" }), "9");
    expect(screen.queryByRole("textbox", { name: "Kleur 1" })).not.toBeInTheDocument();
    expect(screen.getByText("Deze hardwaremodus genereert zijn kleuren automatisch.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Snelheid"), { target: { value: "2" } });
    await user.click(screen.getByRole("button", { name: "Instellingen toepassen" }));

    const stateCall = await waitFor(() => {
      const call = vi.mocked(fetch).mock.calls.find(([input]) => requestUrl(input).endsWith("/state"));
      expect(call).toBeDefined();
      return call;
    });
    expect(requestJson(stateCall?.[1])).toEqual({ state: { power: true, mode_index: 9, speed: 2 } });
  });
});
