import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #13: the lockout page shows a dash, not its entity name, and never NaN.

const { tpm } = vi.hoisted(() => ({ tpm: { getInfo: vi.fn() } }));

vi.mock("@/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks")>()),
  useTPM: () => tpm,
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import TPMLockoutPage from "./page";

function serve(values: Record<string, string>) {
  const capabilities = Object.entries(values).map(([name, value]) => ({ name, value, supported: true }));
  tpm.getInfo.mockResolvedValue({ success: true, data: { capabilities, nvIndexes: [] } });
}

beforeEach(() => {
  tpm.getInfo.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("TPMLockoutPage text", () => {
  it("shows a dash in the locked-out text", async () => {
    serve({ lockoutCounter: "32", maxAuthFail: "32", lockoutInterval: "600", lockoutRecovery: "600" });
    render(<TPMLockoutPage />);
    expect(await screen.findByText(/^Failed auth threshold reached — LOCKOUT hierarchy/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("&mdash;");
  });

  it.each([
    ["missing", {}],
    ["not a number", { lockoutCounter: "n/a", maxAuthFail: "n/a", lockoutInterval: "n/a", lockoutRecovery: "n/a" }],
  ])("shows Unknown, not 0, for a value that is %s", async (_name, values) => {
    serve(values as Record<string, string>);
    render(<TPMLockoutPage />);
    expect(await screen.findByText(/^The server did not send the auth counter or the failure threshold/)).toBeTruthy();
    const text = document.body.textContent ?? "";
    expect(text).not.toContain("NaN");
    // The state drawn from the values claims nothing.
    expect(text).not.toContain("Operational");
    expect(text).not.toContain("Auth counter below failure threshold");
    expect(text).not.toMatch(/\(\d+%\)/);
    expect(screen.queryAllByText(/^0\b/)).toHaveLength(0);
    // Counter, threshold, recovery and tick interval each read Unknown.
    expect(screen.getAllByText(/^Unknown\b/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText(/^\/ Unknown$/)).toBeTruthy();
  });

  it("shows Unknown only for the value that is missing", async () => {
    serve({ lockoutCounter: "0", maxAuthFail: "32", lockoutInterval: "0" });
    render(<TPMLockoutPage />);
    expect(await screen.findByText(/^Auth counter below failure threshold/)).toBeTruthy();
    expect(screen.getByText("Operational")).toBeTruthy();
    expect(document.body.textContent).toContain("(0%)");
    // The tick interval was sent as 0; the recovery interval was not sent.
    expect(screen.getAllByText(/^0$/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^Unknown$/).length).toBeGreaterThan(0);
  });
});
