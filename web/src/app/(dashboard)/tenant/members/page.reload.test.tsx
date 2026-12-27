import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #2033: every op served; the gates are tested in the *.capability-gate.test.tsx files.
vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import MembersPage from "./page";

// #27: the SDK's useApi and useMutation are real here, so a reload keeps
// the list it has and a tenant change runs as in the browser. The IAM
// calls are stand-ins whose answers the tests hold back.

const authResult = { tenantId: "tenant-1", isLoading: false };
const iamResult = { listUsers: vi.fn(), listRoles: vi.fn(), assignRole: vi.fn(), deleteUser: vi.fn() };
const toastResult = { toast: vi.fn() };
const invitationHooks = { create: { mutateAsync: vi.fn(), isLoading: false } };

vi.mock("@/contexts/AuthContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/AuthContext")>()),
  useAuth: () => authResult,
}));

vi.mock("@/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks")>()),
  useIAM: () => iamResult,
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

const ada = { id: "u-1", email: "ada@example.test", name: "Ada Lovelace", roles: [] };
const alan = { id: "u-2", email: "alan@example.test", name: "Alan Turing", roles: [] };
const grace = { id: "u-3", email: "grace@example.test", name: "Grace Hopper", roles: [] };

type ListAnswer = { success: boolean; data?: { users: object[] }; error?: { message: string } };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function listed(users: object[]): ListAnswer {
  return { success: true, data: { users } };
}

function row(name: string) {
  return screen.getByText(name).closest("tr") as HTMLTableRowElement;
}

// Removes a member and holds back the list read that follows; returns its resolver.
async function removeAndHoldReload(name: string) {
  const reload = deferred<ListAnswer>();
  iamResult.listUsers.mockReturnValueOnce(reload.promise);
  fireEvent.click(within(row(name)).getByRole("menuitem", { name: /remove member/i }));
  await waitFor(() => expect(iamResult.listUsers).toHaveBeenCalledTimes(2));
  return reload;
}

beforeEach(() => {
  authResult.tenantId = "tenant-1";
  vi.spyOn(window, "confirm").mockReturnValue(true);
  iamResult.listRoles.mockResolvedValue({ success: true, data: { roles: [] } });
  iamResult.deleteUser.mockResolvedValue({ success: true, data: {} });
  iamResult.listUsers.mockResolvedValueOnce(listed([ada, alan]));
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("MembersPage list reload", () => {
  it("keeps the rows and the open row menu while the list is read again, then shows the new list", async () => {
    render(<MembersPage />);
    await screen.findByText("Alan Turing");

    const reload = await removeAndHoldReload("Alan Turing");
    expect(screen.getByText("Ada Lovelace")).toBeTruthy();
    expect(within(row("Alan Turing")).getByRole("menuitem", { name: /remove member/i })).toBeTruthy();

    await act(async () => {
      reload.resolve(listed([ada]));
      await reload.promise;
    });
    await waitFor(() => expect(screen.queryByText("Alan Turing")).toBeNull());
    expect(screen.getByText("Ada Lovelace")).toBeTruthy();
  });

  it("shows a failed reload as an error", async () => {
    render(<MembersPage />);
    await screen.findByText("Alan Turing");

    const reload = await removeAndHoldReload("Alan Turing");
    await act(async () => {
      reload.resolve({ success: false, error: { message: "list refused by the server" } });
      await reload.promise;
    });
    expect(await screen.findByText("Error loading members")).toBeTruthy();
    expect(screen.getByText("list refused by the server")).toBeTruthy();
    expect(screen.queryByText("Ada Lovelace")).toBeNull();
  });

  it("never shows the rows of the tenant before after a tenant change", async () => {
    const { rerender } = render(<MembersPage />);
    await screen.findByText("Ada Lovelace");

    const next = deferred<ListAnswer>();
    iamResult.listUsers.mockReturnValueOnce(next.promise);
    authResult.tenantId = "tenant-2";
    rerender(<MembersPage />);

    await waitFor(() =>
      expect(iamResult.listUsers).toHaveBeenLastCalledWith(expect.objectContaining({ tenantId: "tenant-2" })),
    );
    expect(screen.queryByText("Ada Lovelace")).toBeNull();
    expect(screen.queryByText("Alan Turing")).toBeNull();
    expect(screen.queryByText(/members? in your tenant/)).toBeNull();

    await act(async () => {
      next.resolve(listed([grace]));
      await next.promise;
    });
    expect(await screen.findByText("Grace Hopper")).toBeTruthy();
    expect(screen.queryByText("Ada Lovelace")).toBeNull();
  });
});
