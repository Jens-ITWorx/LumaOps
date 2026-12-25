import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, renderApp, requestJson, requestUrl } from "../test/render";
import { AutomationsPage } from "./AutomationsPage";

const automation = {
  id: "automation-1",
  name: "Avond",
  description: "Rustige verlichting",
  enabled: true,
  trigger: { type: "time", at: "20:00", weekdays: [0, 1, 2, 3, 4] },
  actions: [{ type: "scene", scene_id: "scene-1" }],
  timezone: "Europe/Brussels",
  cooldown_seconds: 60,
  conflict_key: "woonkamer",
  last_run_at: null,
  next_run_at: "2026-07-15T18:00:00Z",
  last_error: null,
};

describe("AutomationsPage", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      if (url.includes("/runs")) return Promise.resolve(jsonResponse({ items: [{ id: "run-1", automation_id: automation.id, status: "succeeded", trigger: { type: "manual" }, result: {}, error: null, started_at: "2026-07-15T12:00:00Z", finished_at: "2026-07-15T12:00:01Z" }], total: 1, limit: 25, offset: 0 }));
      if (url.endsWith(`/automations/${automation.id}`) && init?.method === "PUT") return Promise.resolve(jsonResponse({ ...automation, enabled: false }));
      if (url.includes("/automations")) return Promise.resolve(jsonResponse({ items: [automation], total: 1, limit: 200, offset: 0 }));
      if (url.includes("/scenes")) return Promise.resolve(jsonResponse({ items: [{ id: "scene-1", name: "Avondrust" }], total: 1, limit: 200, offset: 0 }));
      return Promise.resolve(jsonResponse({}));
    }));
  });

  it("toggles an automation and exposes its run history", async () => {
    const user = userEvent.setup();
    renderApp(<AutomationsPage />, "/automations");
    expect(await screen.findByText("Avond")).toBeInTheDocument();
    await user.click(screen.getByTitle("Uitschakelen"));
    await waitFor(() => {
      const update = vi.mocked(fetch).mock.calls.find(([input, init]) => requestUrl(input).endsWith(`/automations/${automation.id}`) && init?.method === "PUT");
      expect(update).toBeDefined();
      expect(requestJson(update?.[1])).toMatchObject({ enabled: false, conflict_key: "woonkamer" });
    });
    await user.click(screen.getByTitle("Historiek"));
    expect(await screen.findByText("Geslaagd")).toBeInTheDocument();
    expect(screen.getByText("Handmatig")).toBeInTheDocument();
  });
});
