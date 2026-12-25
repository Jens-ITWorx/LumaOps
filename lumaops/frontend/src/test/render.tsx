import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderResult } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ReactElement } from "react";
import { ToastProvider } from "../components/Toast";
import { I18nProvider } from "../lib/i18n";
import { PreferencesProvider } from "../lib/preferences";
import { ThemeProvider } from "../lib/theme";

export function renderApp(element: ReactElement, route = "/"): RenderResult {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <PreferencesProvider>
        <I18nProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={[route]}>{element}</MemoryRouter>
          </ToastProvider>
        </I18nProvider>
        </PreferencesProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

export function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json", "X-Request-ID": "test-request" },
  });
}

export function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

export function requestJson(init?: RequestInit): unknown {
  return typeof init?.body === "string" ? JSON.parse(init.body) as unknown : null;
}
