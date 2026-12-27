import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
}));

import ProtectedPage from "./page";

function hasCookie(name: string): boolean {
  return document.cookie.split("; ").some((c) => c.startsWith(`${name}=`));
}

afterEach(() => {
  cleanup();
  push.mockReset();
  replace.mockReset();
  document.cookie = "jwt=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("ProtectedPage", () => {
  it("sends a visitor without a session to the sign-in page", () => {
    render(<ProtectedPage />);

    expect(push).toHaveBeenCalledWith("/auth/webauthn");
  });

  it("stays with a session and offers Log out, which ends it", () => {
    document.cookie = "jwt=bearer-1; path=/";
    render(<ProtectedPage />);

    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Protected Page" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Log Out" }));

    expect(hasCookie("jwt")).toBe(false);
    expect(replace).toHaveBeenCalledWith("/auth/webauthn");
  });
});
