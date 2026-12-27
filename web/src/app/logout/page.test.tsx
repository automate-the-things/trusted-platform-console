import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
}));

import LogoutPage from "./page";

function cookieNames(): string[] {
  return document.cookie
    .split("; ")
    .filter(Boolean)
    .map((c) => c.split("=")[0]);
}

afterEach(() => {
  cleanup();
  replace.mockReset();
});

describe("LogoutPage", () => {
  it("ends the session and opens the sign-in page", () => {
    document.cookie = "jwt=bearer-1; path=/";
    document.cookie = "refresh=renew-1; path=/";
    document.cookie = "uid=user-7; path=/";

    render(<LogoutPage />);

    expect(screen.getByRole("heading", { name: "Logging Out..." })).toBeTruthy();
    expect(cookieNames()).not.toContain("jwt");
    expect(cookieNames()).not.toContain("refresh");
    expect(cookieNames()).not.toContain("uid");
    expect(replace).toHaveBeenCalledWith("/auth/webauthn");
  });
});
