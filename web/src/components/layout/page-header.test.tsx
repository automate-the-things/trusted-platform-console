import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PageHeader } from "./page-header";

afterEach(() => {
  cleanup();
});

describe("PageHeader", () => {
  it("shows the title as the page heading", () => {
    render(<PageHeader title="Devices" />);
    expect(screen.getByRole("heading", { level: 1, name: "Devices" })).toBeTruthy();
  });

  it("shows the description when one is given", () => {
    render(<PageHeader title="Devices" description="Enrolled hosts" />);
    expect(screen.getByText("Enrolled hosts")).toBeTruthy();
  });

  it("shows the actions", () => {
    render(<PageHeader title="Devices" actions={<button type="button">Add device</button>} />);
    expect(screen.getByRole("button", { name: "Add device" })).toBeTruthy();
  });

  it("shows children as the actions when no actions are given", () => {
    render(
      <PageHeader title="Devices">
        <button type="button">Refresh</button>
      </PageHeader>,
    );
    expect(screen.getByRole("button", { name: "Refresh" })).toBeTruthy();
  });

  it("prefers the actions over children", () => {
    render(
      <PageHeader title="Devices" actions={<button type="button">Add device</button>}>
        <button type="button">Refresh</button>
      </PageHeader>,
    );
    expect(screen.getByRole("button", { name: "Add device" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull();
  });

  it("passes other attributes to its container", () => {
    render(<PageHeader title="Devices" data-testid="devices-header" />);
    expect(screen.getByTestId("devices-header").textContent).toContain("Devices");
  });
});
