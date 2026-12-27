import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import DashboardError from "./error";

const originalLocation = window.location;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  // jsdom does not navigate; record where the page sends the operator.
  Object.defineProperty(window, "location", { configurable: true, value: { href: "http://localhost/compute" } });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
});

describe("DashboardError", () => {
  it("shows the error's message and its digest", () => {
    const error = Object.assign(new Error("backend unreachable"), { digest: "d-123" });
    render(<DashboardError error={error} reset={vi.fn()} />);

    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText("backend unreachable")).toBeTruthy();
    expect(screen.getByText("Error ID: d-123")).toBeTruthy();
  });

  it("shows a general message and no digest when the error has neither", () => {
    render(<DashboardError error={new Error("")} reset={vi.fn()} />);

    expect(screen.getByText("An unexpected error occurred")).toBeTruthy();
    expect(screen.queryByText(/Error ID:/)).toBeNull();
  });

  it("tries again through reset", () => {
    const reset = vi.fn();
    render(<DashboardError error={new Error("boom")} reset={reset} />);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("opens the dashboard from Go to dashboard", () => {
    render(<DashboardError error={new Error("boom")} reset={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Go to dashboard" }));

    expect(window.location.href).toBe("/dashboard");
  });
});
