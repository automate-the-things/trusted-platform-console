import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// #13: every parsed entry can be reached on the page, and the text names no
// control that the page does not have.

const { tpm } = vi.hoisted(() => ({ tpm: { getEventLog: vi.fn() } }));

vi.mock("@/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks")>()),
  useTPM: () => tpm,
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import TPMEventLogPage from "./page";

afterEach(() => {
  cleanup();
});

describe("TPMEventLogPage entries", () => {
  it("shows the last of 201 entries and names no missing control", async () => {
    const entries = Array.from({ length: 201 }, (_, i) => ({
      eventNum: i + 1,
      pcrIndex: 4,
      eventType: "EV_IPL",
      digestCount: 0,
      digests: [],
      eventSize: 0,
      eventString: `entry-${i + 1}`,
    }));
    tpm.getEventLog.mockResolvedValue({
      success: true,
      data: { eventLog: "", format: "tcg2", eventCount: 201, entries },
    });
    render(<TPMEventLogPage />);

    expect(await screen.findByText("entry-1")).toBeTruthy();
    expect(screen.getByText("entry-201")).toBeTruthy();
    expect(screen.queryByText(/Filter by PCR/)).toBeNull();
  });
});
