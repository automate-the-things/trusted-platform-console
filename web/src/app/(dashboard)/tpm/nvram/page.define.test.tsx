import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #13: the define dialog refuses a handle or a size that it cannot send as
// typed, with a message and without a request.

const { tpm, toast } = vi.hoisted(() => ({
  tpm: { getInfo: vi.fn(), defineNVRAM: vi.fn() },
  toast: vi.fn(),
}));

vi.mock("@/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks")>()),
  useTPM: () => tpm,
  useToast: () => ({ toast }),
}));

vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import TPMNVRAMPage from "./page";

async function define(handle: string, size: string): Promise<HTMLElement> {
  render(<TPMNVRAMPage />);
  fireEvent.click(screen.getByRole("button", { name: "Define Index" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByPlaceholderText("0x1500001"), { target: { value: handle } });
  fireEvent.change(within(dialog).getByRole("spinbutton"), { target: { value: size } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Define" }));
  return dialog;
}

beforeEach(() => {
  toast.mockReset();
  tpm.getInfo.mockReset();
  tpm.getInfo.mockResolvedValue({ success: true, data: { capabilities: [], nvIndexes: [] } });
  tpm.defineNVRAM.mockReset();
  tpm.defineNVRAM.mockResolvedValue({ success: true, data: { status: {} } });
});

afterEach(() => {
  cleanup();
});

describe("TPMNVRAMPage define", () => {
  it.each(["0x1500001zz", "22020097zz", "0x", "", "0x00FFFFFF", "0x02000000"])(
    "refuses the handle %j with a message and sends nothing",
    async (handle) => {
      const dialog = await define(handle, "32");
      expect(await within(dialog).findByText(/^Invalid handle/)).toBeTruthy();
      expect(tpm.defineNVRAM).not.toHaveBeenCalled();
      expect(toast).not.toHaveBeenCalled();
    }
  );

  it.each(["0", "2049", "-1", "1.5", ""])(
    "refuses the size %j with a message and sends nothing",
    async (size) => {
      const dialog = await define("0x1500001", size);
      expect(await within(dialog).findByText(/^Invalid size/)).toBeTruthy();
      expect(tpm.defineNVRAM).not.toHaveBeenCalled();
      expect(toast).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["0x01000000", 0x01000000, 1],
    ["0x01FFFFFF", 0x01ffffff, 2048],
    ["22020097", 22020097, 32],
  ])("accepts the handle %s", async (handle, index, size) => {
    await define(handle, String(size));
    await waitFor(() => expect(tpm.defineNVRAM).toHaveBeenCalledTimes(1));
    expect(tpm.defineNVRAM.mock.calls[0][0]).toMatchObject({ index, size });
  });
});
