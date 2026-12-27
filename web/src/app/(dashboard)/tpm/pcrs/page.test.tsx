import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #13: no value of one bank ever stands under the name of another, and a copy
// that the clipboard refuses is reported as such.

const { tpm, toast } = vi.hoisted(() => ({
  tpm: { getPCRs: vi.fn(), extendPCR: vi.fn() },
  toast: vi.fn(),
}));

vi.mock("@/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks")>()),
  useTPM: () => tpm,
  useTPMOps: () => ({ extendPCR: { mutateAsync: tpm.extendPCR, isLoading: false } }),
  useToast: () => ({ toast }),
}));

vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

// The bank selector as a native select: the page's handling of a change is
// under test here, not the dropdown.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
    <select data-testid="bank" value={value} onChange={(e) => onValueChange(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

import TPMPCRsPage from "./page";

const hex = (byte: number, size: number) => byte.toString(16).padStart(2, "0").repeat(size);
const b64 = (byte: number, size: number) => btoa(String.fromCharCode(byte).repeat(size));

const SHA256_HEX = hex(0xa5, 32);
const SHA1_HEX = hex(0x5a, 20);
const sha256 = {
  success: true,
  data: {
    pcrValues: [
      { index: 0, value: b64(0xa5, 32) },
      { index: 8, value: b64(0xa5, 32) },
      { index: 9, value: b64(0, 32) },
    ],
  },
};
const sha1 = { success: true, data: { pcrValues: [{ index: 0, value: b64(0x5a, 20) }] } };

const writeText = vi.fn();

async function renderSha256() {
  tpm.getPCRs.mockResolvedValueOnce(sha256);
  render(<TPMPCRsPage />);
  await screen.findAllByText(SHA256_HEX);
}

async function pickSha1() {
  await act(async () => {
    fireEvent.change(screen.getByTestId("bank"), { target: { value: "SHA1" } });
  });
  expect(screen.getByText("SHA1 bank")).toBeTruthy();
}

/** The figure on a card, read from the card's title. */
function figure(title: string): string | null | undefined {
  return screen.getByText(title).parentElement?.parentElement?.querySelector(".text-2xl")?.textContent;
}

async function expectNothingOfSha256() {
  expect(screen.queryAllByText(SHA256_HEX)).toHaveLength(0);
  for (const title of ["Total PCRs", "Measured PCRs", "Unused PCRs"]) expect(figure(title)).toBe("—");
  await act(async () => {
    fireEvent.click(screen.getByText("Copy All"));
  });
  expect(writeText).not.toHaveBeenCalled();
}

beforeEach(() => {
  tpm.getPCRs.mockReset();
  toast.mockReset();
  writeText.mockReset();
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

afterEach(() => {
  cleanup();
});

describe("TPMPCRsPage change of bank", () => {
  it("shows no value of the old bank while the new bank is being read", async () => {
    await renderSha256();
    let answer: (value: unknown) => void = () => {};
    tpm.getPCRs.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    await pickSha1();

    await expectNothingOfSha256();
    expect(screen.getByText("Loading PCRs...")).toBeTruthy();

    await act(async () => answer(sha1));
    expect(screen.getByText(SHA1_HEX)).toBeTruthy();
    expect(figure("Total PCRs")).toBe("1");
  });

  it("shows no value of the old bank after the read of the new bank failed", async () => {
    await renderSha256();
    tpm.getPCRs.mockResolvedValueOnce({ success: false, error: { code: "INTERNAL", message: "bank SHA1 is not allocated" } });
    await pickSha1();

    expect(await screen.findByText("bank SHA1 is not allocated")).toBeTruthy();
    await expectNothingOfSha256();
    expect(screen.getByText("The SHA1 bank could not be read")).toBeTruthy();
  });
});

describe("TPMPCRsPage descriptions", () => {
  it("names both uses of PCR 8", async () => {
    await renderSha256();
    expect(screen.getByText("GRUB bootloader / kernel cmdline")).toBeTruthy();
    expect(screen.getByText("BIOS/UEFI code")).toBeTruthy();
  });
});

describe("TPMPCRsPage copy", () => {
  it("says that a copy worked", async () => {
    await renderSha256();
    fireEvent.click(screen.getByText("Copy All"));

    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "success" })));
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it("reports a copy that the clipboard refuses", async () => {
    writeText.mockImplementation(async () => {
      throw new Error("denied");
    });
    await renderSha256();
    fireEvent.click(screen.getByText("Copy All"));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Copy failed", variant: "destructive" })),
    );
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: "success" }));
  });
});
