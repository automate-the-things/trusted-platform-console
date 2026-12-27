import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VTPM } from "@/types/device";

// The vTPM table reports a refused delete with the server's reason and keeps
// the row, and offers only the actions the console can do: Suspend, Resume
// and Migrate have no server route and are not offered.

const { vtpm, toast, push } = vi.hoisted(() => ({
  vtpm: { deleteBundle: vi.fn() },
  toast: vi.fn(),
  push: vi.fn(),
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
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

// The Radix menu's portal does not settle in jsdom, so row menus render inline.
vi.mock("@/components/ui/dropdown-menu", async (importOriginal) => {
  const Pass = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  const Item = ({ children, onClick, disabled }: { children?: React.ReactNode; onClick?: () => void; disabled?: boolean }) => (
    <button type="button" role="menuitem" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
  return {
    ...(await importOriginal<typeof import("@/components/ui/dropdown-menu")>()),
    DropdownMenu: Pass,
    DropdownMenuTrigger: Pass,
    DropdownMenuContent: Pass,
    DropdownMenuLabel: Pass,
    DropdownMenuSeparator: () => null,
    DropdownMenuItem: Item,
  };
});

import { VTPMTable } from "./vtpm-table";

function vtpmRow(state: VTPM["state"], name = `vm-${state}`): VTPM {
  return {
    id: `b-${state}`,
    name,
    state,
    vmId: `b-${state}`,
    vmName: name,
    tpmVersion: "2.0",
    createdAt: "2026-01-02T03:04:05Z",
    pcrProfile: "",
  } as VTPM;
}

const rejections: unknown[] = [];
const onRejection = (reason: unknown) => {
  rejections.push(reason);
};

beforeEach(() => {
  vtpm.deleteBundle.mockReset();
  toast.mockReset();
  push.mockReset();
  rejections.length = 0;
  process.on("unhandledRejection", onRejection);
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  process.off("unhandledRejection", onRejection);
  vi.restoreAllMocks();
  cleanup();
});

describe("VTPMTable delete", () => {
  it("shows the server's reason for a refused delete, keeps the row and leaves no unhandled rejection", async () => {
    vtpm.deleteBundle.mockResolvedValue({
      success: false,
      error: { code: "CONFLICT", message: "bundle is in use", status: 409 },
    });
    const onVTPMChange = vi.fn();
    render(<VTPMTable vtpms={[vtpmRow("active")]} onVTPMChange={onVTPMChange} />);

    const row = screen.getAllByText("vm-active")[0].closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("menuitem", { name: /Delete/ }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "destructive", description: expect.stringContaining("in use") }),
      ),
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(rejections).toEqual([]);
    expect(onVTPMChange).not.toHaveBeenCalled();
    expect(screen.getAllByText("vm-active").some((el) => el.closest("tr"))).toBe(true);
    expect((within(row).getByRole("button", { name: /Open menu/ }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("VTPMTable actions", () => {
  it("offers no Suspend, Resume or Migrate in any state", () => {
    render(
      <VTPMTable
        vtpms={[vtpmRow("active"), vtpmRow("suspended"), vtpmRow("sealed"), vtpmRow("migrating")]}
      />,
    );

    for (const name of [/Suspend/, /Resume/, /Migrate/]) {
      expect(screen.queryAllByRole("menuitem", { name })).toHaveLength(0);
    }
    expect(screen.getAllByRole("menuitem", { name: /View Details/ })).toHaveLength(4);
    expect(screen.getAllByRole("menuitem", { name: /Delete/ })).toHaveLength(4);
  });
});
