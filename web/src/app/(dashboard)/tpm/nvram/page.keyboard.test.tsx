import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #13: the attributes of a new NV index are toggle buttons that the keyboard
// reaches and changes, and that say whether they are on.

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

const TABBABLE = "button, input, select, textarea, a[href], [tabindex]";

// jsdom has no Tab navigation: move the focus to the next element in
// document order that a browser's Tab reaches.
function tab(container: HTMLElement): Element | null {
  const order = Array.from(container.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled
  );
  const next = order[order.indexOf(document.activeElement as HTMLElement) + 1];
  next?.focus();
  return document.activeElement;
}

// jsdom does not run a native button's activation on Space: send the keys,
// then the click a browser sends for a focused <button> on Space.
function space(el: Element) {
  fireEvent.keyDown(el, { key: " ", code: "Space" });
  fireEvent.keyUp(el, { key: " ", code: "Space" });
  if (el instanceof HTMLButtonElement) el.click();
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

describe("TPMNVRAMPage define attributes", () => {
  it("reaches an attribute with Tab, toggles it with Space and sends it", async () => {
    render(<TPMNVRAMPage />);
    fireEvent.click(screen.getByRole("button", { name: "Define Index" }));
    const dialog = await screen.findByRole("dialog");
    const group = within(dialog).getByRole("group", { name: "Attributes" });

    within(dialog).getByLabelText(/^Owner-hierarchy password/).focus();
    expect(tab(dialog)).toBe(within(group).getByRole("button", { name: "AUTHREAD" }));
    tab(dialog);
    const ownerRead = tab(dialog) as HTMLElement;
    expect(ownerRead).toBe(within(group).getByRole("button", { name: "OWNERREAD" }));
    expect(ownerRead.getAttribute("type")).toBe("button");
    expect(ownerRead.getAttribute("aria-pressed")).toBe("false");

    space(ownerRead);
    await waitFor(() =>
      expect(within(group).getByRole("button", { name: "OWNERREAD" }).getAttribute("aria-pressed")).toBe("true")
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Define" }));
    await waitFor(() => expect(tpm.defineNVRAM).toHaveBeenCalledTimes(1));
    expect(tpm.defineNVRAM.mock.calls[0][0].attributes).toEqual(["AUTHREAD", "AUTHWRITE", "OWNERREAD"]);
  });

  it("states each attribute's state and turns one off", async () => {
    render(<TPMNVRAMPage />);
    fireEvent.click(screen.getByRole("button", { name: "Define Index" }));
    const dialog = await screen.findByRole("dialog");
    const group = within(dialog).getByRole("group", { name: "Attributes" });

    const pressed = within(group)
      .getAllByRole("button")
      .map((b) => [b.textContent, b.getAttribute("aria-pressed")]);
    expect(pressed).toEqual([
      ["AUTHREAD", "true"],
      ["AUTHWRITE", "true"],
      ["OWNERREAD", "false"],
      ["OWNERWRITE", "false"],
      ["PPREAD", "false"],
      ["PPWRITE", "false"],
      ["WRITELOCK", "false"],
      ["READLOCK", "false"],
      ["NO_DA", "false"],
    ]);

    space(within(group).getByRole("button", { name: "AUTHWRITE" }));
    await waitFor(() =>
      expect(within(group).getByRole("button", { name: "AUTHWRITE" }).getAttribute("aria-pressed")).toBe("false")
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Define" }));
    await waitFor(() => expect(tpm.defineNVRAM).toHaveBeenCalledTimes(1));
    expect(tpm.defineNVRAM.mock.calls[0][0].attributes).toEqual(["AUTHREAD"]);
  });
});
