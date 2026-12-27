import type { ReactElement, ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #2033: every op served; the gates are tested in the *.capability-gate.test.tsx files.
vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import MembersPage from "./page";

// #27: the page shows a member the server sends without a role as one, and
// keeps a member's row locked until its role change or removal has ended.
// The SDK's useMutation is real here; the IAM calls are stand-ins.

const toastResult = { toast: vi.fn() };
const authResult = { tenantId: "tenant-1", isLoading: false };
const apiResult: {
  data: { users: unknown[]; roles?: unknown[] };
  isLoading: boolean;
  error: null;
  refetch: ReturnType<typeof vi.fn>;
} = {
  data: { users: [] },
  isLoading: false,
  error: null,
  refetch: vi.fn(),
};
const iamResult = { assignRole: vi.fn(), deleteUser: vi.fn() };
const invitationHooks = { create: { mutateAsync: vi.fn(), isLoading: false } };

vi.mock("@/contexts/AuthContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/AuthContext")>()),
  useAuth: () => authResult,
}));

vi.mock("@/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks")>()),
  useIAM: () => iamResult,
  // The page reads answers tagged with the tenant they were read for (#27).
  useApi: () => ({ ...apiResult, data: { tenantId: authResult.tenantId, data: apiResult.data } }),
  useToast: () => toastResult,
  useInvitation: () => invitationHooks,
}));

// The row menu renders its items inline; the item's onClick is the table's own.
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <div role="menu">{children}</div>,
  DropdownMenuLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => (
    <div role="menuitem" onClick={onClick}>
      {children}
    </div>
  ),
}));

// The role picker's popover honours open / onOpenChange and an item calls
// its onSelect on click; the role editor itself is real.
vi.mock("@/components/ui/popover", async () => {
  const R = await import("react");
  const Ctx = R.createContext<{ open: boolean; onOpenChange: (open: boolean) => void }>({
    open: false,
    onOpenChange: () => {},
  });
  return {
    Popover: ({
      open,
      onOpenChange,
      children,
    }: {
      open?: boolean;
      onOpenChange: (open: boolean) => void;
      children: ReactNode;
    }) => <Ctx.Provider value={{ open: !!open, onOpenChange }}>{children}</Ctx.Provider>,
    PopoverTrigger: ({ children }: { children: ReactElement<{ onClick?: () => void }> }) => {
      const ctx = R.useContext(Ctx);
      return R.cloneElement(children, { onClick: () => ctx.onOpenChange(!ctx.open) });
    },
    PopoverContent: ({ children }: { children: ReactNode }) => {
      const ctx = R.useContext(Ctx);
      return ctx.open ? <div>{children}</div> : null;
    },
  };
});

vi.mock("@/components/ui/command", () => ({
  Command: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CommandList: ({ children }: { children: ReactNode }) => <div role="listbox">{children}</div>,
  CommandEmpty: () => null,
  CommandGroup: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CommandItem: ({ children, onSelect }: { children: ReactNode; onSelect?: (value: string) => void }) => (
    <div role="option" aria-selected={false} onClick={() => onSelect?.("")}>
      {children}
    </div>
  ),
}));

const users = [
  { id: "u-1", email: "ada@example.test", name: "Ada Lovelace", roles: ["admin"] },
  { id: "u-2", email: "alan@example.test", name: "Alan Turing", roles: [] },
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function row(name: string) {
  return screen.getByText(name).closest("tr") as HTMLTableRowElement;
}

function roleButton(name: string) {
  return within(row(name)).getByRole("combobox", { name: "Select role" }) as HTMLButtonElement;
}

function menuButton(name: string) {
  return within(row(name)).getByRole("button", { name: /^Actions for / }) as HTMLButtonElement;
}

function pickRole(name: string, label: string) {
  fireEvent.click(roleButton(name));
  fireEvent.click(within(row(name)).getByRole("option", { name: new RegExp(`^${label}`) }));
}

function removeMember(name: string) {
  fireEvent.click(within(row(name)).getByRole("menuitem", { name: /remove member/i }));
}

beforeEach(() => {
  apiResult.data = { users };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("MembersPage member without a role", () => {
  it("shows a member with no roles as having none, not as a viewer", () => {
    render(<MembersPage />);
    expect(roleButton("Alan Turing").textContent).toBe("No role");
    expect(row("Alan Turing").textContent).not.toMatch(/Viewer/);
    expect(roleButton("Ada Lovelace").textContent).toBe("Admin");
  });

  it("assigns the role picked for a member without a role", async () => {
    iamResult.assignRole.mockResolvedValue({ data: {} });
    render(<MembersPage />);
    pickRole("Alan Turing", "Viewer");
    await waitFor(() => expect(iamResult.assignRole).toHaveBeenCalledTimes(1));
    expect(iamResult.assignRole).toHaveBeenCalledWith({ tenantId: "tenant-1", userId: "u-2", roleId: "viewer" });
    await waitFor(() => expect(apiResult.refetch).toHaveBeenCalledTimes(1));
  });
});

describe("MembersPage member actions", () => {
  it("keeps the row locked until the role change has ended", async () => {
    const pending = deferred<{ data: object }>();
    iamResult.assignRole.mockReturnValue(pending.promise);
    render(<MembersPage />);
    pickRole("Ada Lovelace", "Member");

    await waitFor(() => expect(iamResult.assignRole).toHaveBeenCalledTimes(1));
    // Let every queued update run: the row must still be locked.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(roleButton("Ada Lovelace").disabled).toBe(true);
    expect(menuButton("Ada Lovelace").disabled).toBe(true);
    expect(roleButton("Alan Turing").disabled).toBe(false);

    await act(async () => {
      pending.resolve({ data: {} });
      await pending.promise;
    });
    await waitFor(() => expect(roleButton("Ada Lovelace").disabled).toBe(false));
    expect(menuButton("Ada Lovelace").disabled).toBe(false);
  });

  it("shows a refused role change once and leaves the member as it was", async () => {
    iamResult.assignRole.mockResolvedValue({ error: { code: "FORBIDDEN", message: "not allowed", status: 403 } });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<MembersPage />);
    pickRole("Ada Lovelace", "Owner");

    // The table's catch sees the refusal, so the request has ended.
    await waitFor(() => expect(logged).toHaveBeenCalledTimes(1));
    expect(logged.mock.calls[0][0]).toBe("Failed to update role:");
    expect(toastResult.toast).toHaveBeenCalledTimes(1);
    expect(toastResult.toast).toHaveBeenCalledWith({
      title: "Failed to update role",
      description: "not allowed",
      variant: "destructive",
    });
    expect(apiResult.refetch).not.toHaveBeenCalled();
    await waitFor(() => expect(roleButton("Ada Lovelace").disabled).toBe(false));
    expect(roleButton("Ada Lovelace").textContent).toBe("Admin");
  });

  it("keeps the row locked until the removal has ended", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const pending = deferred<{ data: object }>();
    iamResult.deleteUser.mockReturnValue(pending.promise);
    render(<MembersPage />);
    removeMember("Ada Lovelace");

    await waitFor(() => expect(iamResult.deleteUser).toHaveBeenCalledWith("tenant-1", "u-1"));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(menuButton("Ada Lovelace").disabled).toBe(true);
    expect(roleButton("Ada Lovelace").disabled).toBe(true);

    await act(async () => {
      pending.resolve({ data: {} });
      await pending.promise;
    });
    await waitFor(() => expect(menuButton("Ada Lovelace").disabled).toBe(false));
    expect(toastResult.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Member removed" }));
  });

  it("shows a refused removal once", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    iamResult.deleteUser.mockResolvedValue({ error: { code: "CONFLICT", message: "last owner", status: 409 } });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<MembersPage />);
    removeMember("Ada Lovelace");

    await waitFor(() => expect(logged).toHaveBeenCalledTimes(1));
    expect(logged.mock.calls[0][0]).toBe("Failed to remove member:");
    expect(toastResult.toast).toHaveBeenCalledTimes(1);
    expect(toastResult.toast).toHaveBeenCalledWith({
      title: "Failed to remove member",
      description: "last owner",
      variant: "destructive",
    });
    expect(apiResult.refetch).not.toHaveBeenCalled();
    await waitFor(() => expect(menuButton("Ada Lovelace").disabled).toBe(false));
  });
});
