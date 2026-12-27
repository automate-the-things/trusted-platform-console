import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { ProxyPoolDialog, type ProxyPoolFormValues } from "./pools/proxy-pool-dialog";
import { ProxyRouteDialog, type ProxyRouteFormValues } from "./proxy-route-dialog";

// The create and edit dialogs fill their form from `initial` each time they
// open, and keep the operator's edits while they stay open.

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

afterEach(() => {
  cleanup();
});

describe("ProxyPoolDialog", () => {
  const A: ProxyPoolFormValues = { id: "pool-a", backends: "http://a:80", balancer: "" };
  const B: ProxyPoolFormValues = { id: "pool-b", backends: "http://b:80", balancer: "round_robin" };
  const dialog = (open: boolean, initial: ProxyPoolFormValues) => (
    <ProxyPoolDialog open={open} mode="edit" initial={initial} saving={false} onCancel={vi.fn()} onSave={vi.fn()} />
  );

  it("fills from initial on open, keeps an edit, and refills when opened again", () => {
    const { rerender } = render(dialog(true, A));
    expect(field("Pool ID").value).toBe("pool-a");
    fireEvent.change(field("Pool ID"), { target: { value: "typed" } });
    rerender(dialog(true, A));
    expect(field("Pool ID").value).toBe("typed");
    rerender(dialog(false, A));
    rerender(dialog(true, A));
    expect(field("Pool ID").value).toBe("pool-a");
  });

  it("refills from a new initial while open, and from the one given on opening", () => {
    const { rerender } = render(dialog(true, A));
    rerender(dialog(true, B));
    expect(field("Pool ID").value).toBe("pool-b");
    expect(field("Balancer").value).toBe("round_robin");
    rerender(dialog(false, B));
    rerender(dialog(true, A));
    expect(field("Pool ID").value).toBe("pool-a");
    expect(field("Backends").value).toBe("http://a:80");
  });
});

describe("ProxyRouteDialog", () => {
  const A: ProxyRouteFormValues = { id: "r-a", hosts: "a.example", pathPrefix: "/", poolId: "pool-a", authMode: "" };
  const B: ProxyRouteFormValues = { id: "r-b", hosts: "b.example", pathPrefix: "/b", poolId: "pool-b", authMode: "" };
  const dialog = (open: boolean, initial: ProxyRouteFormValues) => (
    <ProxyRouteDialog open={open} mode="edit" initial={initial} saving={false} onCancel={vi.fn()} onSave={vi.fn()} />
  );

  it("fills from initial on open, keeps an edit, and refills when opened again", () => {
    const { rerender } = render(dialog(true, A));
    expect(field("Route ID").value).toBe("r-a");
    fireEvent.change(field("Hosts"), { target: { value: "typed.example" } });
    rerender(dialog(true, A));
    expect(field("Hosts").value).toBe("typed.example");
    rerender(dialog(false, A));
    rerender(dialog(true, A));
    expect(field("Hosts").value).toBe("a.example");
  });

  it("refills from a new initial while open", () => {
    const { rerender } = render(dialog(true, A));
    rerender(dialog(true, B));
    expect(field("Route ID").value).toBe("r-b");
    expect(field("Path prefix").value).toBe("/b");
    expect(field("Pool ID").value).toBe("pool-b");
  });
});
