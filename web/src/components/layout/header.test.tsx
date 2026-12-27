import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { AuthProvider } from "@/contexts/AuthContext";
import { SidebarProvider } from "@/components/ui/sidebar";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
  usePathname: () => "/compute/vms",
}));

import { Header } from "./header";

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
  document.cookie = "jwt=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

function signIn() {
  document.cookie = `jwt=${jwtFor({
    sub: "user-7",
    email: "jhahn@example.com",
    tenant_id: "tenant-42",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}; path=/`;
}

function renderHeader() {
  render(
    <AuthProvider>
      <SidebarProvider>
        <Header />
      </SidebarProvider>
    </AuthProvider>,
  );
}

function openMenu() {
  fireEvent.keyDown(screen.getByRole("button", { name: "Account menu" }), { key: "Enter" });
}

describe("Header", () => {
  it("shows the breadcrumbs of the current page", () => {
    renderHeader();
    expect(screen.getByRole("navigation", { name: "Breadcrumb" }).textContent).toContain("VMS");
  });

  it("shows the account's initial on the menu button", async () => {
    signIn();
    renderHeader();

    await waitFor(() => expect(screen.getByRole("button", { name: "Account menu" }).textContent).toBe("J"));
  });

  it("opens the account menu with the account's email and workspace", async () => {
    signIn();
    renderHeader();

    openMenu();

    expect((await screen.findByTestId("header-account-email")).textContent).toBe("jhahn@example.com");
    expect(screen.getByText("tenant-42")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Log out" })).toBeTruthy();
  });

  it("ends the session from Log out and opens the sign-in page", async () => {
    signIn();
    renderHeader();

    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Log out" }));

    expect(document.cookie.split("; ").some((c) => c.startsWith("jwt="))).toBe(false);
    expect(replace).toHaveBeenCalledWith("/auth/webauthn");
  });
});
