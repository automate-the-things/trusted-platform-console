import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

import AdminLayout from "./layout";

function jwtFor(payload: Record<string, unknown>): string {
  const b64 = (o: Record<string, unknown>) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none", typ: "JWT" })}.${b64(payload)}.sig`;
}

const exp = Math.floor(Date.now() / 1000) + 3600;

afterEach(() => {
  cleanup();
  push.mockReset();
  document.cookie = "jwt=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("AdminLayout", () => {
  it("says it is verifying the session before it has read it", () => {
    document.cookie = `jwt=${jwtFor({ sub: "user-7", email: "op@example.com", tenant_id: "tenant-42", exp })}; path=/`;

    // The server render, and so the first paint, has not read the cookie yet.
    const html = renderToString(
      <AdminLayout>
        <p>admin content</p>
      </AdminLayout>,
    );

    const shell = document.createElement("div");
    shell.innerHTML = html;
    expect(shell.textContent).toContain("Verifying authentication...");
    expect(shell.textContent).not.toContain("admin content");
  });

  it("sends a visitor without a session to the sign-in page and shows no content", () => {
    render(
      <AdminLayout>
        <p>admin content</p>
      </AdminLayout>,
    );

    expect(push).toHaveBeenCalledWith("/auth/webauthn");
    expect(screen.getByText("Verifying authentication...")).toBeTruthy();
    expect(screen.queryByText("admin content")).toBeNull();
  });

  it("shows the content and the workspace of the session", () => {
    document.cookie = `jwt=${jwtFor({ sub: "user-7", email: "op@example.com", tenant_id: "tenant-42", exp })}; path=/`;

    render(
      <AdminLayout>
        <p>admin content</p>
      </AdminLayout>,
    );

    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText("admin content")).toBeTruthy();
    expect(screen.getByText("Workspace:")).toBeTruthy();
    expect(screen.getByText("tenant-42")).toBeTruthy();
  });

  it("shows no workspace when the session names none", () => {
    document.cookie = `jwt=${jwtFor({ sub: "user-7", email: "op@example.com", exp })}; path=/`;

    render(
      <AdminLayout>
        <p>admin content</p>
      </AdminLayout>,
    );

    expect(screen.getByText("admin content")).toBeTruthy();
    expect(screen.queryByText("Workspace:")).toBeNull();
  });
});
