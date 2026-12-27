import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";

import { SIDEBAR_COOKIE_NAME, SidebarProvider, useSidebar } from "./sidebar";

function Probe() {
  const { state, toggleSidebar } = useSidebar();
  return (
    <button type="button" onClick={toggleSidebar}>
      {state}
    </button>
  );
}

function clearCookie() {
  document.cookie = `${SIDEBAR_COOKIE_NAME}=; path=/; max-age=0`;
}

describe("SidebarProvider", () => {
  afterEach(() => {
    cleanup();
    clearCookie();
  });

  it("is expanded by default when no cookie is set", () => {
    render(
      <SidebarProvider>
        <Probe />
      </SidebarProvider>
    );
    expect(screen.getByRole("button").textContent).toBe("expanded");
  });

  it("restores the collapsed state from the cookie", () => {
    document.cookie = `${SIDEBAR_COOKIE_NAME}=false; path=/`;
    render(
      <SidebarProvider>
        <Probe />
      </SidebarProvider>
    );
    expect(screen.getByRole("button").textContent).toBe("collapsed");
  });

  it("renders defaultOpen on the server", () => {
    expect(
      renderToString(
        <SidebarProvider defaultOpen={false}>
          <Probe />
        </SidebarProvider>
      )
    ).toContain("collapsed");
  });

  it("toggles and persists the state to the cookie", () => {
    render(
      <SidebarProvider>
        <Probe />
      </SidebarProvider>
    );
    act(() => {
      screen.getByRole("button").click();
    });
    expect(screen.getByRole("button").textContent).toBe("collapsed");
    expect(document.cookie).toContain(`${SIDEBAR_COOKIE_NAME}=false`);
    act(() => {
      screen.getByRole("button").click();
    });
    expect(screen.getByRole("button").textContent).toBe("expanded");
    expect(document.cookie).toContain(`${SIDEBAR_COOKIE_NAME}=true`);
  });
});
