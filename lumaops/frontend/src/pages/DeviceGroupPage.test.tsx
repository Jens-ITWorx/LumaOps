import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { DeviceGroupPage } from "./DeviceGroupPage";
import { jsonResponse, renderApp, requestJson, requestUrl } from "../test/render";

const capabilities = {
  power: true, restore: true, rgb: true, brightness: true, color_temperature: false, effect: true, speed: true,
  direction: true, multiple_colors: true, per_zone: true, per_segment: false, per_led: true, profiles: true,
  readable_state: true, max_leds: 40, min_brightness: 0, max_brightness: 100, min_speed: 0, max_speed: 2,
};
const modes = [
  { index: 0, name: "Direct", flags: 32, speed_min: null, speed_max: null, brightness: false, colors_min: 0, colors_max: 0 },
  { index: 1, name: "Custom", flags: 544, speed_min: null, speed_max: null, brightness: false, colors_min: 0, colors_max: 0 },
  { index: 9, name: "Rainbow", flags: 513, speed_min: 0, speed_max: 2, brightness: false, colors_min: 0, colors_max: 0 },
];
const modules = [0, 1, 2, 3].map((index) => ({
  id: `ram-${index}`, connector_id: "openrgb-local", external_id: `ram-${index}`, fingerprint: `ram-${index}`,
  source: "openrgb", device_type: "dram", owner: "openrgb", name: "Corsair Vengeance RGB Pro SL DDR4", alias: null,
  vendor: "Corsair", model: "Corsair DRAM RGB Device", serial: null, location: `I2C: SMBus, address 0x${(0x58 + index).toString(16)}`,
  ip_address: null, firmware_version: null, controller_index: index, capabilities: { ...capabilities, max_leds: 10 },
  state: { power: true, colors: Array.from({ length: 10 }, () => ({ red: 86, green: 96, blue: 255 })), mode: "Custom", mode_index: 1 },
  zones: [], modes, metadata: {}, led_count: 10, online: true, hidden: false, favorite: false, exclude_global: false,
  read_only: false, blocked: false, experimental: false, room_id: null, tags: [], error_status: null,
  last_detected_at: "2026-07-16T00:00:00Z", last_command_at: null,
}));
const group = {
  id: "dram-family", kind: "device-family", device_type: "dram", connector_id: "openrgb-local",
  name: "Corsair Vengeance RGB Pro SL DDR4", vendor: "Corsair", model: "Corsair DRAM RGB Device",
  online: true, online_count: 4, module_count: 4, led_count: 40, capabilities,
  state: { power: true, colors: [{ red: 86, green: 96, blue: 255 }], mode: "Custom", mode_index: 1 },
  modes, mixed: false, devices: modules,
};

describe("DeviceGroupPage", () => {
  it("controls the RAM family and links every physical module", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (requestUrl(input).endsWith("/state") && init?.method === "POST") {
        return Promise.resolve(jsonResponse({ status: "succeeded", results: modules.map(() => ({ status: "succeeded" })) }));
      }
      return Promise.resolve(jsonResponse(group));
    }));
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/device-groups/:groupId" element={<DeviceGroupPage />} /></Routes>, "/device-groups/dram-family");

    expect(await screen.findByText("4 fysieke modules", { exact: false })).toBeInTheDocument();
    expect(screen.getAllByText(/^Slot [AB][12], 0X5/)).toHaveLength(4);
    const color = screen.getByRole("textbox", { name: "Kleur 1" });
    await user.clear(color);
    await user.type(color, "#2244aa");
    await user.click(screen.getByRole("button", { name: "Instellingen toepassen" }));

    const stateCall = await waitFor(() => {
      const call = vi.mocked(fetch).mock.calls.find(([input]) => requestUrl(input).endsWith("/state"));
      expect(call).toBeDefined();
      return call;
    });
    expect(requestJson(stateCall?.[1])).toEqual({
      state: { power: true, mode_index: 1, colors: [{ red: 34, green: 68, blue: 170 }] },
    });
  });
});
