import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #13: the keys page says "Copied" only when the clipboard took the key.

const { tpm, idevid, toast } = vi.hoisted(() => ({
  tpm: { getEK: vi.fn(), getSRK: vi.fn(), getEKCertificate: vi.fn() },
  idevid: { getIAKInfo: vi.fn(), getIDevIDInfo: vi.fn() },
  toast: vi.fn(),
}));

vi.mock("@/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks")>()),
  useTPM: () => tpm,
  useIDevID: () => idevid,
  useToast: () => ({ toast }),
}));

vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

// The row menu without its popup, which jsdom takes most of a minute to place.
vi.mock("@/components/ui/dropdown-menu", () => {
  const Plain = ({ children }: { children: ReactNode }) => <>{children}</>;
  return {
    DropdownMenu: Plain,
    DropdownMenuTrigger: Plain,
    DropdownMenuContent: Plain,
    DropdownMenuItem: ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
      <button onClick={onClick}>{children}</button>
    ),
  };
});

import TPMKeysPage from "./page";

const PEM = "-----BEGIN PUBLIC KEY-----\nek\n-----END PUBLIC KEY-----";
const writeText = vi.fn();

async function copyEK() {
  render(<TPMKeysPage />);
  fireEvent.click(await screen.findByText("Copy Public Key"));
  expect(writeText).toHaveBeenCalledWith(PEM);
}

beforeEach(() => {
  tpm.getEK.mockResolvedValue({ success: true, data: { publicKey: PEM, algorithm: "RSA-2048", handle: 0x81010001 } });
  tpm.getSRK.mockResolvedValue({ data: null });
  idevid.getIAKInfo.mockResolvedValue({ data: null });
  idevid.getIDevIDInfo.mockResolvedValue({ data: null });
  toast.mockReset();
  writeText.mockReset();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

afterEach(() => {
  cleanup();
});

describe("TPMKeysPage row menu", () => {
  it("names each row's menu button with its key", async () => {
    tpm.getSRK.mockImplementation(async (req?: { handle?: number }) =>
      req?.handle ? { data: null } : { success: true, data: { publicKey: "srk", algorithm: "RSA-2048", handle: 0x81000001 } },
    );
    render(<TPMKeysPage />);

    expect(await screen.findByRole("button", { name: "Actions for Endorsement Key" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Actions for Storage Root Key (SSRK)" })).toBeTruthy();
  });
});

describe("TPMKeysPage copy", () => {
  it("says that a copy worked", async () => {
    writeText.mockResolvedValue(undefined);
    await copyEK();

    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "success" })));
  });

  it("reports a copy that the clipboard refuses", async () => {
    writeText.mockImplementation(async () => {
      throw new Error("denied");
    });
    await copyEK();

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Copy failed", variant: "destructive" })),
    );
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: "success" }));
  });
});
