import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push }),
}));

import Home from "./page";

afterEach(() => {
  cleanup();
  replace.mockReset();
  push.mockReset();
});

describe("Home", () => {
  it("opens the sign-in page in place of the root, so Back does not return to it", () => {
    const { container } = render(<Home />);

    expect(replace).toHaveBeenCalledWith("/auth/webauthn");
    expect(push).not.toHaveBeenCalled();
    expect(container.childElementCount).toBe(0);
  });
});
