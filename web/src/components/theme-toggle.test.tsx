import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "dark", setTheme: vi.fn() }),
}));

import { ThemeToggle } from "./theme-toggle";

describe("ThemeToggle", () => {
  it("renders a disabled placeholder on the server", () => {
    const html = renderToString(<ThemeToggle />);
    expect(html).toContain("disabled");
    expect(html).not.toContain('aria-label="Toggle theme"');
  });

  it("renders the enabled menu trigger in the browser", () => {
    render(<ThemeToggle />);
    const button = screen.getByRole("button", { name: "Toggle theme" });
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(button.getAttribute("aria-label")).toBe("Toggle theme");
  });
});
