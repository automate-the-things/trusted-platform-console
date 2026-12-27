import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #13: the SDK reports a refusal as an answer with success: false. Each NV
// operation shows the server's error for it, and no success message.

const { tpm, toast } = vi.hoisted(() => ({
  tpm: {
    getInfo: vi.fn(),
    readNVRAM: vi.fn(),
    defineNVRAM: vi.fn(),
    writeNVRAM: vi.fn(),
    undefineNVRAM: vi.fn(),
  },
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

const REFUSAL = "TPM_RC_NV_AUTHORIZATION";
const refused = { success: false, error: { code: "FORBIDDEN", message: REFUSAL, status: 403 } };

const successes = () => toast.mock.calls.map(([t]) => t).filter((t) => t.variant === "success");

async function openRow(title: string): Promise<HTMLElement> {
  render(<TPMNVRAMPage />);
  fireEvent.click(await screen.findByTitle(title));
  return screen.findByRole("dialog");
}

beforeEach(() => {
  toast.mockReset();
  for (const fn of Object.values(tpm)) fn.mockReset();
  tpm.getInfo.mockResolvedValue({
    success: true,
    data: {
      capabilities: [],
      nvIndexes: [{ handle: 0x01500001, type: "ordinary", size: 32, authRead: true, authWrite: true }],
    },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TPMNVRAMPage row buttons", () => {
  it("names each row's Read, Write and Undefine with its index", async () => {
    tpm.getInfo.mockResolvedValue({
      success: true,
      data: {
        capabilities: [],
        nvIndexes: [
          { handle: 0x01500001, type: "ordinary", size: 32, authRead: true, authWrite: true },
          { handle: 0x01500002, type: "ordinary", size: 32, authRead: true, authWrite: true },
        ],
      },
    });
    render(<TPMNVRAMPage />);

    for (const index of ["0x01500001", "0x01500002"]) {
      for (const op of ["Read", "Write", "Undefine"]) {
        const button = await screen.findByRole("button", { name: `${op} NV index ${index}` });
        expect(button.getAttribute("title")).toBe(op);
      }
    }
  });
});

describe("TPMNVRAMPage refusals", () => {
  it("shows the error of a refused read and no data", async () => {
    tpm.readNVRAM.mockResolvedValue(refused);
    const dialog = await openRow("Read");
    fireEvent.click(within(dialog).getByRole("button", { name: "Read" }));

    expect(await within(dialog).findByText(REFUSAL)).toBeTruthy();
    expect(within(dialog).queryByText("Hex")).toBeNull();
  });

  it("shows the error of a refused write and keeps the typed text", async () => {
    tpm.writeNVRAM.mockResolvedValue(refused);
    const dialog = await openRow("Write");
    fireEvent.change(within(dialog).getByLabelText("Data (UTF-8 text)"), { target: { value: "typed" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Write" }));

    expect(await within(dialog).findByText(REFUSAL)).toBeTruthy();
    expect(within(dialog).getByDisplayValue("typed")).toBeTruthy();
    expect(successes()).toEqual([]);
  });

  it("shows the error of a refused define and keeps the typed handle", async () => {
    tpm.defineNVRAM.mockResolvedValue(refused);
    render(<TPMNVRAMPage />);
    fireEvent.click(screen.getByRole("button", { name: "Define Index" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/^Handle/), { target: { value: "0x1500002" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Define" }));

    expect(await within(dialog).findByText(REFUSAL)).toBeTruthy();
    expect(within(dialog).getByDisplayValue("0x1500002")).toBeTruthy();
    expect(successes()).toEqual([]);
  });

  it("shows the error of a refused undefine", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    tpm.undefineNVRAM.mockResolvedValue(refused);
    render(<TPMNVRAMPage />);
    fireEvent.click(await screen.findByTitle("Undefine"));

    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(successes()).toEqual([]);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: REFUSAL, variant: "destructive" }));
  });
});

describe("TPMNVRAMPage copy", () => {
  async function copyHex(writeText: () => Promise<void>) {
    vi.stubGlobal("navigator", { ...window.navigator, clipboard: { writeText } });
    tpm.readNVRAM.mockResolvedValue({ success: true, data: { data: btoa("abc") } });
    const dialog = await openRow("Read");
    fireEvent.click(within(dialog).getByRole("button", { name: "Read" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Copy" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
  }

  it("reports a copy that the clipboard refuses", async () => {
    await copyHex(() => Promise.reject(new Error("denied")));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
    expect(successes()).toEqual([]);
  });

  it("says so when the copy works", async () => {
    await copyHex(() => Promise.resolve());
    expect(successes()).toHaveLength(1);
  });
});
