import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, renderApp } from "../test/render";
import { SetupPage } from "./SetupPage";

describe("SetupPage", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({
      completed: false,
      current_step: "welcome",
      report: {},
    })));
  });

  it("handles a fresh empty persisted report before the first inspection", async () => {
    const user = userEvent.setup();
    renderApp(<SetupPage />, "/setup");
    await user.click(await screen.findByRole("button", { name: "Configuratie starten" }));
    expect(await screen.findByRole("heading", { name: "Opslagrechten" })).toBeInTheDocument();
    expect(screen.getByText("Voer de systeemcontrole uit om mountrechten te testen.")).toBeInTheDocument();
  });
});
