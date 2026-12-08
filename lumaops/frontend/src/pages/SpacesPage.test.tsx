import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, renderApp, requestJson, requestUrl } from "../test/render";
import { SpacesPage } from "./SpacesPage";

const device = {
  id: "device-1",
  alias: null,
  name: "Bureaulamp",
};

describe("SpacesPage", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      if (url.includes("/rooms")) return Promise.resolve(jsonResponse([]));
      if (url.includes("/devices")) return Promise.resolve(jsonResponse({ items: [device], total: 1, limit: 500, offset: 0 }));
      if (url.includes("/groups") && (init?.method ?? "GET") === "POST") return Promise.resolve(jsonResponse({ id: "group-1", name: "Bureau", device_count: 1 }, 201));
      if (url.includes("/groups")) return Promise.resolve(jsonResponse([]));
      return Promise.resolve(jsonResponse({}));
    }));
  });

  it("creates a static and dynamic group from the management form", async () => {
    const user = userEvent.setup();
    renderApp(<SpacesPage />, "/spaces");
    await user.click(await screen.findByRole("button", { name: "Nieuwe groep" }));
    await screen.findByText("Bureaulamp");
    await user.type(screen.getByLabelText("Naam"), "Bureau");
    await user.type(screen.getByLabelText("Dynamische tags (optioneel)"), "bureau, rgb");
    await user.click(screen.getByRole("checkbox", { name: "Bureaulamp" }));
    await user.click(screen.getByRole("button", { name: "Aanmaken" }));

    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls;
      const create = calls.find(([input, init]) => requestUrl(input).endsWith("/api/v1/groups") && init?.method === "POST");
      expect(create).toBeDefined();
      expect(requestJson(create?.[1])).toMatchObject({
        name: "Bureau",
        device_ids: ["device-1"],
        dynamic_query: { tags: ["bureau", "rgb"], match: "all" },
      });
    });
  });
});
