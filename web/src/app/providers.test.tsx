import { act, cleanup, render, screen } from "@testing-library/react";
import { useTheme } from "next-themes";
import { usePlatformClient } from "trusted-platform-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useToast } from "@/hooks/use-toast";
import { Providers } from "./providers";

// A child that reads every provider: the SDK client, the theme and the toaster.
function Probe() {
  const client = usePlatformClient();
  const { theme } = useTheme();
  const { toast } = useToast();
  return (
    <div>
      <p>client: {client ? "ready" : "missing"}</p>
      <p>theme: {theme}</p>
      <button type="button" onClick={() => toast({ title: "Saved", description: "the change is stored" })}>
        Notify
      </button>
    </div>
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Providers", () => {
  it("renders the children inside the SDK, theme and toast providers", async () => {
    render(
      <Providers>
        <Probe />
      </Providers>,
    );

    expect(screen.getByText("client: ready")).toBeTruthy();
    expect(screen.getByText("theme: system")).toBeTruthy();

    await act(async () => {
      screen.getByRole("button", { name: "Notify" }).click();
    });

    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(screen.getByText("the change is stored")).toBeTruthy();
  });
});
