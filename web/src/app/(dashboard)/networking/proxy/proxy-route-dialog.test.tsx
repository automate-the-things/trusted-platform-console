import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ProxyRoute } from "trusted-platform-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProxyRouteDialog, proxyRouteFromForm, proxyRouteToForm } from "./proxy-route-dialog";

// proxy-dialogs.test.tsx covers how the form fills; this file covers what it
// lets through and the route that comes out.

/** Opens the dialog on route (create when absent); sent collects the routes to send. */
function open({ route, saving = false }: { route?: ProxyRoute; saving?: boolean } = {}) {
  const sent: ProxyRoute[] = [];
  const onCancel = vi.fn();
  const initial = proxyRouteToForm(route ?? {});
  render(
    <ProxyRouteDialog
      open
      mode={route ? "edit" : "create"}
      initial={initial}
      saving={saving}
      onCancel={onCancel}
      onSave={(values) => sent.push(proxyRouteFromForm(values, route))}
    />,
  );
  return { sent, onCancel };
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const fill = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

const COMPLETE = { "Route ID": "r1", "Path prefix": "/api", "Pool ID": "p1", "Auth mode": "token" };

afterEach(cleanup);

describe("ProxyRouteDialog", () => {
  it("sends a new route with its hosts split and its fields trimmed", () => {
    const { sent } = open();
    expect(button("Save").disabled).toBe(true);
    for (const [label, value] of Object.entries(COMPLETE)) fill(label, label === "Auth mode" ? value : ` ${value} `);
    fill("Hosts", "a.example, ,b.example ");
    fireEvent.click(button("Save"));
    expect(sent).toEqual([
      { id: "r1", hosts: ["a.example", "b.example"], pathPrefix: "/api", poolId: "p1", auth: { mode: "token" } },
    ]);
  });

  it("does not need a host", () => {
    const { sent } = open();
    for (const [label, value] of Object.entries(COMPLETE)) fill(label, value);
    fireEvent.click(button("Save"));
    expect(sent.map((r) => r.hosts)).toEqual([[]]);
  });

  it.each([
    ["Route ID", "  "],
    ["Pool ID", "  "],
    ["Auth mode", ""],
    ["Path prefix", ""],
    ["Path prefix", "api"],
  ])("does not save with %s %j", (label, value) => {
    const { sent } = open();
    for (const [l, v] of Object.entries(COMPLETE)) fill(l, v);
    expect(button("Save").disabled).toBe(false);
    fill(label, value);
    expect(button("Save").disabled).toBe(true);
    fireEvent.click(button("Save"));
    expect(sent).toEqual([]);
  });

  it("fixes the ID on edit and keeps the fields the form does not show", () => {
    const route: ProxyRoute = {
      id: "r1",
      hosts: ["a.example"],
      pathPrefix: "/api",
      poolId: "p1",
      stripPrefix: true,
      auth: { mode: "token", requiredScopes: ["read"] },
    };
    const { sent } = open({ route });
    expect(field("Route ID").disabled).toBe(true);
    fill("Pool ID", "p2");
    fill("Auth mode", "mtls-or-token");
    fireEvent.click(button("Save"));
    expect(sent).toEqual([
      { ...route, poolId: "p2", auth: { mode: "mtls-or-token", requiredScopes: ["read"] } },
    ]);
  });

  it("closes on Cancel and on Escape", () => {
    const { onCancel, sent } = open();
    fireEvent.click(button("Cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(sent).toEqual([]);
  });

  it("neither closes nor saves again while saving", () => {
    const { onCancel, sent } = open({
      route: { id: "r1", pathPrefix: "/", poolId: "p1", auth: { mode: "public" } },
      saving: true,
    });
    expect(button("Save").disabled).toBe(true);
    expect(button("Cancel").disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(button("Close"));
    expect(onCancel).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });
});
