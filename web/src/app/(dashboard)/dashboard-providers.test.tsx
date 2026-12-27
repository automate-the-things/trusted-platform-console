import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
  usePathname: () => "/dashboard",
}));

import { DashboardProviders } from "./dashboard-providers";

function jwtFor(payload: Record<string, unknown>): string {
  const b64 = (o: Record<string, unknown>) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none", typ: "JWT" })}.${b64(payload)}.sig`;
}

// jsdom spends seconds resolving ':modal'; nothing in the shell is modal.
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

describe("DashboardProviders", () => {
  it("sends a visitor without a session to the sign-in page and shows no content", async () => {
    render(
      <DashboardProviders>
        <p>dashboard content</p>
      </DashboardProviders>,
    );

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/auth/webauthn"));
    expect(screen.queryByText("dashboard content")).toBeNull();
    expect(screen.queryByRole("main")).toBeNull();
  });

  it("shows the content inside the console shell with a session", async () => {
    document.cookie = `jwt=${jwtFor({
      sub: "user-7",
      email: "op@example.com",
      tenant_id: "tenant-42",
      exp: Math.floor(Date.now() / 1000) + 3600,
    })}; path=/`;

    render(
      <DashboardProviders>
        <p>dashboard content</p>
      </DashboardProviders>,
    );

    const main = await screen.findByRole("main");
    expect(main.textContent).toBe("dashboard content");
    expect((await screen.findByTestId("sidebar-account-email")).textContent).toBe("op@example.com");
    expect(replace).not.toHaveBeenCalled();
  });
});
