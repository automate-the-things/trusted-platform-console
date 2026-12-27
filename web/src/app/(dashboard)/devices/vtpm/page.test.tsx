import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The vTPM list reports what the server answered: a refused or thrown read
// is a failure with the server's message and Retry, an empty answer is
// "No vTPM instances found", every page of the list is read, and a bundle
// without a creation date shows it as unknown.

const { vtpm, toast } = vi.hoisted(() => ({
  vtpm: {
    listBundles: vi.fn(),
    createBundle: vi.fn(),
    deleteBundle: vi.fn(),
    sealData: vi.fn(),
  },
  toast: vi.fn(),
}));

vi.mock("@/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks")>()),
  useVTPM: () => vtpm,
  useToast: () => ({ toast }),
}));

vi.mock("@/hooks/use-toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-toast")>()),
  useToast: () => ({ toast }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/devices/vtpm",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import VTPMPage from "./page";

const EMPTY = "No vTPM instances found";

beforeEach(() => {
  for (const fn of Object.values(vtpm)) fn.mockReset();
  toast.mockReset();
});

afterEach(() => {
  cleanup();
});

function rows() {
  return screen.queryAllByRole("row").slice(1);
}

describe("vTPM list read", () => {
  it("shows the server's reason and Retry for a refused read, never the empty text", async () => {
    vtpm.listBundles.mockResolvedValueOnce({
      success: false,
      error: { code: "INTERNAL", message: "bundle store unavailable", status: 500 },
    });
    render(<VTPMPage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("bundle store unavailable");
    expect(screen.queryByText(EMPTY)).toBeNull();

    vtpm.listBundles.mockResolvedValueOnce({
      success: true,
      data: { bundles: [{ id: "b-1", hostname: "vm-back", createdAt: "2026-01-02T03:04:05Z" }], total: 1 },
    });
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect((await screen.findAllByText("vm-back")).some((el) => el.closest("tr"))).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the message of a thrown read and Retry", async () => {
    vtpm.listBundles.mockRejectedValueOnce(new Error("connection lost"));
    render(<VTPMPage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("connection lost");
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  it("shows the empty text and no error for a successful empty answer", async () => {
    vtpm.listBundles.mockResolvedValue({ success: true, data: { bundles: [], total: 0 } });
    render(<VTPMPage />);

    expect(await screen.findByText(EMPTY)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("vTPM list paging", () => {
  it("reads past the first 100 bundles", async () => {
    const all = Array.from({ length: 101 }, (_, i) => ({
      id: `b-${i}`,
      hostname: `host-${i}`,
      createdAt: "2026-01-02T03:04:05Z",
    }));
    vtpm.listBundles.mockImplementation(async (req?: { options?: { limit?: number; offset?: number } }) => {
      const offset = req?.options?.offset ?? 0;
      const limit = req?.options?.limit ?? all.length;
      return { success: true, data: { bundles: all.slice(offset, offset + limit), total: all.length } };
    });
    render(<VTPMPage />);

    expect((await screen.findAllByText("host-100")).some((el) => el.closest("tr"))).toBe(true);
    expect(rows()).toHaveLength(101);
  });
});

describe("vTPM list creation date", () => {
  it("shows a missing creation date as unknown, not as the current time", async () => {
    vtpm.listBundles.mockResolvedValue({
      success: true,
      data: { bundles: [{ id: "b-nodate", hostname: "vm-nodate" }], total: 1 },
    });
    render(<VTPMPage />);

    await screen.findAllByText("vm-nodate");
    const row = rows().find((r) => within(r).queryAllByText("vm-nodate").length > 0);
    expect(row).toBeDefined();
    expect(within(row!).getByText("Unknown")).toBeTruthy();
    const year = String(new Date().getFullYear());
    expect(row!.textContent).not.toContain(year);
  });
});
