import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { AuthGate } from "./App";
import { jsonResponse, renderApp, requestJson, requestUrl } from "./test/render";

afterEach(() => vi.mocked(globalThis.fetch).mockRestore());

test("shows protected content when authentication is disabled", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    jsonResponse({ auth_enabled: false, authenticated: true }),
  );
  renderApp(<AuthGate><div>protected content</div></AuthGate>);
  expect(await screen.findByText("protected content")).toBeInTheDocument();
});

test("requires the admin token before rendering protected content", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = requestUrl(input);
    if (url.endsWith("/auth/login")) {
      expect(requestJson(init)).toEqual({ token: "a".repeat(32) });
      return Promise.resolve(jsonResponse({ auth_enabled: true, authenticated: true }));
    }
    return Promise.resolve(jsonResponse({
      auth_enabled: true,
      authenticated: fetchMock.mock.calls.some(([, request]) => request?.method === "POST"),
    }));
  });
  const user = userEvent.setup();
  renderApp(<AuthGate><div>protected content</div></AuthGate>);

  await user.type(await screen.findByLabelText("Beheertoken"), "a".repeat(32));
  await user.click(screen.getByRole("button", { name: "Aanmelden" }));

  await waitFor(() => expect(screen.getByText("protected content")).toBeInTheDocument());
});
