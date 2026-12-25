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

test("offers Authentik first and keeps the admin token as emergency access", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    jsonResponse({ auth_enabled: true, authenticated: false, user: null, sso: { enabled: true, provider: "Authentik" } }),
  );
  const user = userEvent.setup();
  renderApp(<AuthGate><div>protected content</div></AuthGate>);

  const sso = await screen.findByRole("link", { name: /Aanmelden met Authentik/ });
  expect(sso).toHaveAttribute("href", expect.stringMatching(/^\/api\/v1\/auth\/oidc\/start\?next=%2F/));
  expect(screen.getByLabelText("Beheertoken")).not.toBeVisible();
  await user.click(screen.getByText("Noodtoegang met beheertoken"));
  expect(screen.getByLabelText("Beheertoken")).toBeVisible();
  expect(screen.queryByText("protected content")).not.toBeInTheDocument();
});

test("explains a refused Authentik login and clears the reason from the address bar", async () => {
  window.history.replaceState(null, "", "/?aanmelden=geweigerd");
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    jsonResponse({ auth_enabled: true, authenticated: false, user: null, sso: { enabled: true, provider: "Authentik" } }),
  );
  renderApp(<AuthGate><div>protected content</div></AuthGate>);

  expect(await screen.findByRole("alert")).toHaveTextContent("geen toegang tot LumaOps");
  expect(window.location.search).toBe("");
});
