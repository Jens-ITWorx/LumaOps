import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, renderApp, requestJson, requestUrl } from "../test/render";
import { OverviewPage } from "./OverviewPage";

const blue = { red: 0, green: 0, blue: 255 };
const device = (id: string, name: string, patch: object = {}) => ({ id, name, alias: null, device_type: "light", online: true, hidden: false, read_only: false, blocked: false, exclude_global: false, owner: "openrgb", led_count: 12, zones: [], state: { power: true, colors: [blue] }, capabilities: { power: true, rgb: true, per_led: true }, ...patch });

interface Sent { id: string; state: { power?: boolean; brightness?: number; colors?: Array<typeof blue> } }

function serve({ emergency = false, brightness }: { emergency?: boolean; brightness?: number } = {}) {
  const sent: Sent[] = [];
  vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
    const url = requestUrl(input);
    const command = /devices\/([^/]+)\/state/.exec(url);
    if (command) {
      const { state } = requestJson(init) as { state: Sent["state"] };
      sent.push({ id: command[1]!, state });
      return Promise.resolve(jsonResponse({ id: "c", status: "succeeded", state: { ...state, brightness: state.brightness ?? brightness } }));
    }
    if (url.includes("/api/v1/system")) return Promise.resolve(jsonResponse({ health: { status: "healthy", components: {}, checked_at: "" }, warnings: [], emergency_stop: emergency }));
    if (url.includes("/api/v1/devices")) return Promise.resolve(jsonResponse({ items: [device("lamp", "Bureaulamp"), device("safe", "Beveiligd", { read_only: true }), device("pad", "Controller", { online: false })], total: 3, limit: 500, offset: 0 }));
    return Promise.resolve(jsonResponse({}));
  }));
  return sent;
}

afterEach(() => vi.unstubAllGlobals());

function slide(name: string, key: string) {
  const slider = screen.getByRole("slider", { name });
  fireEvent.keyDown(slider, { key });
  fireEvent.keyUp(slider, { key });
}

describe("OverviewPage, de lichttafel", () => {
  it("sends one colour to every writable device and leaves protected and offline ones alone", async () => {
    const sent = serve();
    renderApp(<OverviewPage />);
    await screen.findByRole("button", { name: /Bureaulamp, 12 leds/ });
    slide("Kleur", "End");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ id: "lamp", state: { power: true, colors: [{ red: 255, green: 28, blue: 107 }] } });
  });

  it("turns a chosen device off when it is dimmed to zero", async () => {
    const sent = serve();
    renderApp(<OverviewPage />);
    await userEvent.click(await screen.findByRole("button", { name: /Bureaulamp, 12 leds/ }));
    expect(screen.getByRole("heading", { name: "Bureaulamp" })).toBeInTheDocument();
    slide("Helderheid", "Home");
    await waitFor(() => expect(sent).toEqual([{ id: "lamp", state: { power: false } }]));
  });

  it("paints single leds by dragging and sends the whole device once, on release", async () => {
    // jsdom has no PointerEvent; a mouse event carries the same coordinates.
    vi.stubGlobal("PointerEvent", MouseEvent);
    const sent = serve();
    renderApp(<OverviewPage />);
    const strip = await screen.findByRole("button", { name: /Bureaulamp, 12 leds/ });
    await userEvent.click(screen.getByRole("button", { name: "Schilderen" }));
    fireEvent.keyDown(screen.getByRole("slider", { name: "Kleur" }), { key: "End" });
    strip.getBoundingClientRect = () => ({ left: 0, top: 0, width: 120, height: 20 }) as DOMRect;
    document.elementFromPoint = () => strip;
    fireEvent.pointerDown(strip, { clientX: 5, clientY: 5, button: 0 });
    fireEvent.pointerMove(strip, { clientX: 15, clientY: 5 });
    fireEvent.pointerMove(strip, { clientX: 35, clientY: 5 });
    expect(sent).toHaveLength(0);
    fireEvent.pointerUp(strip);
    await waitFor(() => expect(sent).toHaveLength(1));
    const colors = sent[0]!.state.colors!;
    expect(colors).toHaveLength(12);
    expect(colors.map((color) => color.red === 255)).toEqual([true, true, true, true, ...Array.from({ length: 8 }, () => false)]);
  });

  it("raises a separate hardware dimmer once, so brightness is not counted twice", async () => {
    const sent = serve({ brightness: 40 });
    renderApp(<OverviewPage />);
    await screen.findByRole("button", { name: /Bureaulamp, 12 leds/ });
    slide("Kleur", "End");
    await waitFor(() => expect(sent.map((item) => item.state.brightness)).toEqual([undefined, 100]));
  });

  it("gives several chosen parts the same preset colour at once", async () => {
    const sent = serve();
    renderApp(<OverviewPage />);
    await screen.findByRole("button", { name: /Bureaulamp, 12 leds/ });
    await userEvent.click(within(screen.getByRole("group", { name: "Onderdelen kiezen" })).getByRole("button", { name: "Bureaulamp" }));
    await userEvent.click(screen.getByRole("button", { name: "Groen" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ id: "lamp", state: { power: true, colors: [{ red: 46, green: 255, blue: 0 }] } });
  });

  it("starts an effect that every chosen device knows, with its speed in range", async () => {
    const modes = [{ index: 0, name: "Direct", flags: 0, speed_min: null, speed_max: null, brightness: false, colors_min: 0, colors_max: 0 }, { index: 3, name: "Rainbow", flags: 1, speed_min: 0, speed_max: 4, brightness: false, colors_min: 0, colors_max: 0 }];
    const sent: Sent[] = [];
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      const command = /devices\/([^/]+)\/state/.exec(url);
      if (command) { sent.push({ id: command[1]!, state: (requestJson(init) as { state: Sent["state"] }).state }); return Promise.resolve(jsonResponse({ id: "c", status: "succeeded" })); }
      if (url.includes("/api/v1/system")) return Promise.resolve(jsonResponse({ health: { status: "healthy", components: {}, checked_at: "" }, warnings: [], emergency_stop: false }));
      if (url.includes("/api/v1/devices")) return Promise.resolve(jsonResponse({ items: [device("lamp", "Bureaulamp", { modes }), device("strip", "Kast", { modes })], total: 2, limit: 500, offset: 0 }));
      return Promise.resolve(jsonResponse({}));
    }));
    renderApp(<OverviewPage />);
    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Effect" }), "Rainbow");
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent).toEqual([{ id: "lamp", state: { power: true, mode_index: 3, speed: 2 } }, { id: "strip", state: { power: true, mode_index: 3, speed: 2 } }]);
  });

  it("sends nothing while the emergency stop is active", async () => {
    const sent = serve({ emergency: true });
    renderApp(<OverviewPage />);
    expect(await screen.findByText("Vergrendeld")).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Kleur" })).toHaveAttribute("aria-disabled", "true");
    slide("Kleur", "End");
    expect(sent).toHaveLength(0);
  });
});
