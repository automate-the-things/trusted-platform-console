import * as React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The state filter keeps only the rows in the chosen state. The list route
// takes no state, so the page filters on its own. Every row is active today,
// so the filter offers no state that no row can have.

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

// The Radix select does not open in jsdom: a native select stands in for it
// and keeps the page's value and onValueChange.
vi.mock("@/components/ui/select", () => {
  const Ctx = React.createContext<{ value?: string; onValueChange?: (v: string) => void }>({});
  const Select = ({
    value,
    onValueChange,
    children,
  }: {
    value?: string;
    onValueChange?: (v: string) => void;
    children?: React.ReactNode;
  }) => <Ctx.Provider value={{ value, onValueChange }}>{children}</Ctx.Provider>;
  const SelectContent = ({ children }: { children?: React.ReactNode }) => {
    const { value, onValueChange } = React.useContext(Ctx);
    return (
      <select aria-label="State" value={value} onChange={(e) => onValueChange?.(e.target.value)}>
        {children}
      </select>
    );
  };
  const SelectItem = ({ value, children }: { value: string; children?: React.ReactNode }) => (
    <option value={value}>{children}</option>
  );
  const Pass = () => null;
  return { Select, SelectContent, SelectItem, SelectTrigger: Pass, SelectValue: Pass };
});

import VTPMPage from "./page";

const bundles = [{ id: "b-1", manifest: { hostname: "vm-alpha" }, createdAt: new Date().toISOString() }];

beforeEach(() => {
  for (const fn of Object.values(vtpm)) fn.mockReset();
  vtpm.listBundles.mockResolvedValue({ data: { bundles } });
  toast.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("vTPM state filter", () => {
  it("offers only the active state, the one every row has", async () => {
    // Every row is marked active today: no source says a bundle is sealed,
    // migrating or suspended, so those states are not offered.
    render(<VTPMPage />);
    await screen.findAllByText("vm-alpha");

    const select = screen.getByRole("combobox", { name: "State" });
    const values = within(select).getAllByRole("option").map((o) => (o as HTMLOptionElement).value);
    expect(values).toEqual(["all", "active"]);
  });

  it("Active keeps the active bundle and All shows it", async () => {
    render(<VTPMPage />);
    await screen.findAllByText("vm-alpha");

    fireEvent.change(screen.getByRole("combobox", { name: "State" }), { target: { value: "active" } });
    expect((await screen.findAllByText("vm-alpha")).some((el) => el.closest("tr"))).toBe(true);

    fireEvent.change(screen.getByRole("combobox", { name: "State" }), { target: { value: "all" } });
    expect((await screen.findAllByText("vm-alpha")).some((el) => el.closest("tr"))).toBe(true);
  });
});

describe("vTPM list row name", () => {
  // The REST BundleResponse (pkg/api/rest/vtpm_handlers.go) sends hostname at
  // the top level and no manifest: the row shows that host name, not the ID.
  it("shows the top-level hostname of a REST bundle", async () => {
    vtpm.listBundles.mockResolvedValue({
      data: { bundles: [{ id: "b-rest", hostname: "vm-rest-host", created_at: new Date().toISOString() }] },
    });
    render(<VTPMPage />);
    expect((await screen.findAllByText("vm-rest-host")).some((el) => el.closest("tr"))).toBe(true);
  });
});
