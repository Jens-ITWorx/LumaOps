import { afterEach, describe, expect, it, vi } from "vitest";
import { mutationId } from "./client";

const originalCrypto = globalThis.crypto;

afterEach(() => {
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: originalCrypto });
});

describe("mutationId", () => {
  it("uses randomUUID when the browser exposes it", () => {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: { randomUUID: () => "11111111-2222-4333-8444-555555555555" },
    });

    expect(mutationId()).toBe("11111111-2222-4333-8444-555555555555");
  });

  it("creates a UUID v4 when randomUUID is unavailable on an HTTP LAN origin", () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => {
      bytes.fill(0);
      return bytes;
    });
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: { getRandomValues },
    });

    expect(mutationId()).toBe("00000000-0000-4000-8000-000000000000");
    expect(getRandomValues).toHaveBeenCalledOnce();
  });

  it("keeps the UUID format when Web Crypto is entirely unavailable", () => {
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });
    vi.spyOn(Math, "random").mockReturnValue(0);

    expect(mutationId()).toBe("00000000-0000-4000-8000-000000000000");
  });
});
