import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ProxyPool } from "trusted-platform-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProxyPoolDialog, proxyPoolFromForm, proxyPoolToForm } from "./proxy-pool-dialog";

// ../proxy-dialogs.test.tsx covers how the form fills; this file covers what
// it lets through and the pool that comes out.

/** Opens the dialog on pool (create when absent); sent collects the pools to send. */
function open({ pool, saving = false }: { pool?: ProxyPool; saving?: boolean } = {}) {
  const sent: ProxyPool[] = [];
  const onCancel = vi.fn();
  const initial = proxyPoolToForm(pool ?? {});
  render(
    <ProxyPoolDialog
      open
      mode={pool ? "edit" : "create"}
      initial={initial}
      saving={saving}
      onCancel={onCancel}
      onSave={(values) => sent.push(proxyPoolFromForm(values, pool))}
    />,
  );
  return { sent, onCancel };
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const fill = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

afterEach(cleanup);

describe("ProxyPoolDialog", () => {
  it("sends a new pool with one backend for each line and no balancer when none is given", () => {
    const { sent } = open();
    fill("Pool ID", " p1 ");
    fill("Backends", "https://a.example:8443 3\n\n  https://b.example:8443\n");
    fireEvent.click(button("Save"));
    expect(sent).toEqual([
      { id: "p1", backends: [{ url: "https://a.example:8443", weight: 3 }, { url: "https://b.example:8443" }] },
    ]);
  });

  it("saves only with an ID and a backend", () => {
    const { sent } = open();
    expect(button("Save").disabled).toBe(true);
    fill("Pool ID", "p1");
    expect(button("Save").disabled).toBe(true);
    fill("Backends", " \n ");
    expect(button("Save").disabled).toBe(true);
    fill("Backends", "https://a.example");
    expect(button("Save").disabled).toBe(false);
    fill("Pool ID", "  ");
    expect(button("Save").disabled).toBe(true);
    fireEvent.click(button("Save"));
    expect(sent).toEqual([]);
  });

  it("fixes the ID on edit, keeps the fields the form does not show and drops a cleared balancer", () => {
    const pool: ProxyPool = {
      id: "p1",
      backends: [{ url: "https://a.example", weight: 2 }],
      balancer: "round-robin",
      tls: { trustClass: "internal" },
    };
    const { sent } = open({ pool });
    expect(field("Pool ID").disabled).toBe(true);
    fill("Backends", "https://a.example 2\nhttps://b.example");
    fill("Balancer", " ");
    fireEvent.click(button("Save"));
    expect(sent).toEqual([
      {
        id: "p1",
        backends: [{ url: "https://a.example", weight: 2 }, { url: "https://b.example" }],
        tls: { trustClass: "internal" },
      },
    ]);
    expect("balancer" in sent[0]).toBe(false);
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
    const { onCancel, sent } = open({ pool: { id: "p1", backends: [{ url: "https://a.example" }] }, saving: true });
    expect(button("Save").disabled).toBe(true);
    expect(button("Cancel").disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(button("Close"));
    expect(onCancel).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });
});
