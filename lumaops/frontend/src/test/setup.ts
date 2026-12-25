import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, vi } from "vitest";
import { cleanup, configure } from "@testing-library/react";

// Role queries are slow in jsdom; a loaded CI machine needs more than the default second.
configure({ asyncUtilTimeout: 5000 });

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn(),
});

beforeEach(() => {
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});

class EventSourceStub {
  addEventListener = vi.fn();
  close = vi.fn();
  onerror: (() => void) | null = null;
  constructor(public readonly url: string) {}
}

vi.stubGlobal("EventSource", EventSourceStub);
vi.stubGlobal("crypto", { randomUUID: () => "00000000-0000-4000-8000-000000000001" });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
