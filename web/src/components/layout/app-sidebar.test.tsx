import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { AuthProvider } from "@/contexts/AuthContext";
import { SidebarProvider } from "@/components/ui/sidebar";

const replace = vi.fn();
let pathname = "/compute/vms";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
  usePathname: () => pathname,
}));

import { AppSidebar } from "./app-sidebar";

// The entries of one group are covered by app-sidebar-proxy, -switches and
// -vtpm; this file covers how the sidebar follows the page and the account.

function jwtFor(payload: Record<string, unknown>): string {
  const b64 = (o: Record<string, unknown>) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none", typ: "JWT" })}.${b64(payload)}.sig`;
}

// jsdom answers floating-ui's ':modal' probe slowly; nothing here is modal.
const nativeMatches = Element.prototype.matches;

beforeAll(() => {
  Element.prototype.matches = function (this: Element, selector: string) {
    return selector === ":modal" ? false : nativeMatches.call(this, selector);
  };
});

afterAll(() => {
  Element.prototype.matches = nativeMatches;
});

afterEach(() => {
  cleanup();
  replace.mockReset();
  pathname = "/compute/vms";
  document.cookie = "jwt=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

function renderSidebar() {
  render(
    <AuthProvider>
      <SidebarProvider>
        <AppSidebar />
      </SidebarProvider>
    </AuthProvider>,
  );
}

function group(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

describe("AppSidebar navigation", () => {
  it("opens the group of the current page and shows its entries", () => {
    pathname = "/compute/vms";
    renderSidebar();

    expect(group("Compute").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "Virtual Machines" }).getAttribute("href")).toBe("/compute/vms");
    expect(screen.getByRole("link", { name: "Snapshots" }).getAttribute("href")).toBe("/compute/snapshots");
  });

  it("keeps the other groups closed", () => {
    pathname = "/compute/vms";
    renderSidebar();

    expect(group("Data Storage").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: "Object Storage" })).toBeNull();
  });

  it("opens a closed group when its button is pressed", async () => {
    pathname = "/compute/vms";
    renderSidebar();

    fireEvent.click(group("Data Storage"));

    expect(group("Data Storage").getAttribute("aria-expanded")).toBe("true");
    expect((await screen.findByRole("link", { name: "Object Storage" })).getAttribute("href")).toBe("/storage/objects");
  });

  it("opens no group on a page that is not in one", () => {
    pathname = "/dashboard";
    renderSidebar();

    expect(screen.getByRole("link", { name: "Dashboard" }).getAttribute("href")).toBe("/dashboard");
    expect(group("Compute").getAttribute("aria-expanded")).toBe("false");
    expect(group("Networking").getAttribute("aria-expanded")).toBe("false");
  });
});

describe("AppSidebar account", () => {
  it("shows the account and workspace of the session", async () => {
    document.cookie = `jwt=${jwtFor({
      sub: "user-7",
      email: "jhahn@example.com",
      tenant_id: "tenant-42",
      exp: Math.floor(Date.now() / 1000) + 3600,
    })}; path=/`;
    renderSidebar();

    await waitFor(() => expect(screen.getByTestId("sidebar-account-email").textContent).toBe("jhahn@example.com"));
    const account = screen.getByRole("button", { name: "Account menu" });
    expect(account.textContent).toContain("tenant-42");
    expect(account.textContent?.startsWith("J")).toBe(true);
  });

  it("ends the session from Log out and opens the sign-in page", async () => {
    document.cookie = `jwt=${jwtFor({
      sub: "user-7",
      email: "jhahn@example.com",
      exp: Math.floor(Date.now() / 1000) + 3600,
    })}; path=/`;
    renderSidebar();

    fireEvent.keyDown(screen.getByRole("button", { name: "Account menu" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Log out" }));

    expect(document.cookie.split("; ").some((c) => c.startsWith("jwt="))).toBe(false);
    expect(replace).toHaveBeenCalledWith("/auth/webauthn");
  });
});
