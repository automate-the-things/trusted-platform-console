import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "./theme-toggle";

let prefersDark = false;

// floating-ui asks each ancestor of the open menu whether it matches ':modal',
// which jsdom answers slowly; nothing here is modal.
const nativeMatches = Element.prototype.matches;

beforeAll(() => {
  Element.prototype.matches = function (this: Element, selector: string) {
    return selector === ":modal" ? false : nativeMatches.call(this, selector);
  };
});

afterAll(() => {
  Element.prototype.matches = nativeMatches;
});

beforeEach(() => {
  prefersDark = false;
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("dark") ? prefersDark : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
  localStorage.clear();
  document.documentElement.className = "";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderToggle() {
  render(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <ThemeToggle />
    </ThemeProvider>,
  );
}

async function choose(name: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: "Toggle theme" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name }));
}

describe("ThemeToggle", () => {
  it("renders a disabled placeholder on the server", () => {
    const html = renderToString(
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        <ThemeToggle />
      </ThemeProvider>,
    );
    const shell = document.createElement("div");
    shell.innerHTML = html;
    const button = shell.querySelector("button") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-label")).toBeNull();
  });

  it("renders the enabled menu trigger in the browser", () => {
    renderToggle();
    const button = screen.getByRole("button", { name: "Toggle theme" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it("offers Light, Dark and System", async () => {
    renderToggle();

    fireEvent.keyDown(screen.getByRole("button", { name: "Toggle theme" }), { key: "Enter" });

    const items = await screen.findAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Light", "Dark", "System"]);
  });

  it("applies and keeps the dark theme", async () => {
    renderToggle();

    await choose("Dark");

    await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));
    expect(localStorage.getItem("theme")).toBe("dark");
  });

  it("applies and keeps the light theme", async () => {
    renderToggle();

    await choose("Dark");
    await choose("Light");

    await waitFor(() => expect(document.documentElement.classList.contains("light")).toBe(true));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("theme")).toBe("light");
  });

  it("follows the system preference with System", async () => {
    prefersDark = true;
    renderToggle();

    await choose("Light");
    await choose("System");

    await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));
    expect(localStorage.getItem("theme")).toBe("system");
  });
});
