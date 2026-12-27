import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #13: every label in the NV dialogs names the field it stands over, so each
// field is found, and filled, by its label.

const { tpm, toast } = vi.hoisted(() => ({
  tpm: {
    getInfo: vi.fn(),
    readNVRAM: vi.fn(),
    defineNVRAM: vi.fn(),
    writeNVRAM: vi.fn(),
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

async function openRow(title: string): Promise<HTMLElement> {
  render(<TPMNVRAMPage />);
  fireEvent.click(await screen.findByTitle(title));
  return screen.findByRole("dialog");
}

function expectEveryFieldLabelled(dialog: HTMLElement) {
  const fields = Array.from(dialog.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"));
  expect(fields.length).toBeGreaterThan(0);
  for (const field of fields) {
    expect(field.labels?.length ?? 0, `field ${field.outerHTML} has no label`).toBeGreaterThan(0);
  }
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
});

describe("TPMNVRAMPage labels", () => {
  it("links each read dialog label to its field and sends the password typed by label", async () => {
    tpm.readNVRAM.mockResolvedValue({ success: true, data: { data: btoa("hi") } });
    const dialog = await openRow("Read");
    expectEveryFieldLabelled(dialog);
    fireEvent.change(within(dialog).getByLabelText("Auth password (optional)"), { target: { value: "read-pw" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Read" }));

    await waitFor(() => expect(tpm.readNVRAM).toHaveBeenCalledTimes(1));
    expect(tpm.readNVRAM.mock.calls[0][0]).toMatchObject({ password: "read-pw" });
    expect((await within(dialog).findByLabelText("Hex")).tagName).toBe("PRE");
    expect(within(dialog).getByLabelText("Text (UTF-8)").textContent).toBe("hi");
  });

  it("links each define dialog label to its field and sends both passwords typed by label", async () => {
    tpm.defineNVRAM.mockResolvedValue({ success: true, data: { status: {} } });
    render(<TPMNVRAMPage />);
    fireEvent.click(screen.getByRole("button", { name: "Define Index" }));
    const dialog = await screen.findByRole("dialog");
    expectEveryFieldLabelled(dialog);
    expect(within(dialog).getByRole("group", { name: "Attributes" })).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText(/^Handle/), { target: { value: "0x1500002" } });
    fireEvent.change(within(dialog).getByLabelText("Size (bytes)"), { target: { value: "16" } });
    fireEvent.change(within(dialog).getByLabelText("Index auth password (optional)"), { target: { value: "index-pw" } });
    fireEvent.change(within(dialog).getByLabelText("Owner-hierarchy password (if locked)"), {
      target: { value: "owner-pw" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Define" }));

    await waitFor(() => expect(tpm.defineNVRAM).toHaveBeenCalledTimes(1));
    expect(tpm.defineNVRAM.mock.calls[0][0]).toMatchObject({
      index: 0x01500002,
      size: 16,
      password: "index-pw",
      parentPassword: "owner-pw",
    });
  });

  it("links each write dialog label to its field and sends the password typed by label", async () => {
    tpm.writeNVRAM.mockResolvedValue({ success: true, data: {} });
    const dialog = await openRow("Write");
    expectEveryFieldLabelled(dialog);
    fireEvent.change(within(dialog).getByLabelText("Data (UTF-8 text)"), { target: { value: "hi" } });
    fireEvent.change(within(dialog).getByLabelText("Auth password (optional)"), { target: { value: "write-pw" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Write" }));

    await waitFor(() => expect(tpm.writeNVRAM).toHaveBeenCalledTimes(1));
    expect(tpm.writeNVRAM.mock.calls[0][0]).toMatchObject({ password: "write-pw" });
  });
});
