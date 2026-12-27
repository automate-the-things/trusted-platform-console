import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #13: text in any language seals as its UTF-8 bytes and unseals unchanged,
// and the page never shows an old or an altered value as the unsealed one.

const { tpm, toast } = vi.hoisted(() => ({
  tpm: { seal: vi.fn(), unseal: vi.fn() },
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

import TPMSealPage from "./page";

function input(id: string): HTMLInputElement {
  const el = document.getElementById(id);
  expect(el).not.toBeNull();
  return el as HTMLInputElement;
}

async function openUnseal() {
  fireEvent.mouseDown(screen.getByRole("tab", { name: /Unseal Data/ }), { button: 0 });
  await waitFor(() => expect(document.getElementById("unseal-cn")).not.toBeNull());
  fireEvent.change(input("unseal-cn"), { target: { value: "note" } });
}

function clickUnseal() {
  fireEvent.click(screen.getByRole("button", { name: "Unseal Data" }));
}

const destructive = () => toast.mock.calls.map(([t]) => t).filter((t) => t.variant === "destructive");

beforeEach(() => {
  tpm.seal.mockReset();
  tpm.unseal.mockReset();
  toast.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("TPMSealPage text", () => {
  it.each([
    ["é", "w6k="],
    ["漢字", "5ryi5a2X"],
    ["€", "4oKs"],
    ["😀", "8J+YgA=="],
  ])("seals %s as its UTF-8 bytes and unseals it unchanged", async (text, b64) => {
    tpm.seal.mockResolvedValue({ success: true, data: { sealedData: "c2VhbGVk" } });
    render(<TPMSealPage />);
    fireEvent.change(input("seal-cn"), { target: { value: "note" } });
    fireEvent.change(input("seal-data"), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Seal Data" }));

    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(tpm.seal).toHaveBeenCalledWith({ data: b64, cn: "note", pcrIndices: [7] });

    tpm.unseal.mockResolvedValue({ success: true, data: { data: b64 } });
    await openUnseal();
    clickUnseal();
    expect(await screen.findByDisplayValue(text)).toBeTruthy();
  });

  it("shows a value that is not UTF-8 as hex and says that it is not text", async () => {
    // "café" as the page sealed it before #13: one Latin-1 byte for the é.
    tpm.unseal.mockResolvedValue({ success: true, data: { data: btoa("caf\u00e9") } });
    render(<TPMSealPage />);
    await openUnseal();
    clickUnseal();

    expect(await screen.findByDisplayValue("6361 66e9")).toBeTruthy();
    expect(screen.getByText(/not valid UTF-8 text/)).toBeTruthy();
    expect(screen.queryByDisplayValue(/caf/)).toBeNull();
  });

  it("removes the old value when a new unseal starts and keeps it off after a failure", async () => {
    tpm.unseal.mockResolvedValueOnce({ success: true, data: { data: btoa("old secret") } });
    render(<TPMSealPage />);
    await openUnseal();
    clickUnseal();
    expect(await screen.findByDisplayValue("old secret")).toBeTruthy();

    let answer: (v: unknown) => void = () => {};
    tpm.unseal.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    clickUnseal();
    await waitFor(() => expect(screen.queryByDisplayValue("old secret")).toBeNull());

    answer({ success: false, error: { code: "INTERNAL", message: "policy check failed" } });
    await waitFor(() => expect(destructive()).toHaveLength(1));
    expect(destructive()[0].description).toBe("policy check failed");
    expect(screen.queryByDisplayValue("old secret")).toBeNull();
  });

  it("reports an answer with no data and shows no old value", async () => {
    tpm.unseal.mockResolvedValueOnce({ success: true, data: { data: btoa("old secret") } });
    render(<TPMSealPage />);
    await openUnseal();
    clickUnseal();
    expect(await screen.findByDisplayValue("old secret")).toBeTruthy();

    tpm.unseal.mockResolvedValueOnce({ success: true, data: {} });
    clickUnseal();
    await waitFor(() => expect(destructive()).toHaveLength(1));
    expect(destructive()[0].description).toMatch(/no data/);
    expect(screen.queryByDisplayValue("old secret")).toBeNull();
  });
});

describe("TPMSealPage PCR descriptions", () => {
  it("names both uses of PCR 8", () => {
    render(<TPMSealPage />);
    expect(screen.getByText("GRUB bootloader / kernel cmdline")).toBeTruthy();
  });
});
