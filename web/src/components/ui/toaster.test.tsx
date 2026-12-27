import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useToast, type Toast } from "@/hooks/use-toast";
import { Toaster } from "./toaster";

// A control that raises a toast, as a page does.
function Raise(props: Omit<Toast, "id">) {
  const { toast } = useToast();
  return (
    <button type="button" onClick={() => toast(props)}>
      Raise
    </button>
  );
}

afterEach(() => {
  // Toasts live in a module store: dismiss what a test left before the next.
  for (const button of screen.queryAllByRole("button", { name: "Dismiss notification" })) {
    fireEvent.click(button);
  }
  cleanup();
  vi.useRealTimers();
});

describe("Toaster", () => {
  it("shows nothing without a toast", () => {
    render(<Toaster />);
    expect(screen.queryByRole("region", { name: "Notifications" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the title and description of a toast", () => {
    render(
      <>
        <Raise title="Saved" description="The key was rotated" duration={0} />
        <Toaster />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Raise" }));

    const alert = within(screen.getByRole("region", { name: "Notifications" })).getByRole("alert");
    expect(within(alert).getByText("Saved")).toBeTruthy();
    expect(within(alert).getByText("The key was rotated")).toBeTruthy();
  });

  it("shows a toast with only a description", () => {
    render(
      <>
        <Raise description="Nothing changed" duration={0} />
        <Toaster />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Raise" }));

    expect(screen.getByRole("alert").textContent).toBe("Nothing changed");
  });

  it("shows each toast raised", () => {
    render(
      <>
        <Raise title="Refused" variant="destructive" duration={0} />
        <Toaster />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Raise" }));
    fireEvent.click(screen.getByRole("button", { name: "Raise" }));

    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });

  it("removes a toast when it is dismissed", () => {
    render(
      <>
        <Raise title="Saved" duration={0} />
        <Toaster />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Raise" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("region", { name: "Notifications" })).toBeNull();
  });

  it("removes a toast by itself after its duration", () => {
    vi.useFakeTimers();
    render(
      <>
        <Raise title="Saved" duration={3000} />
        <Toaster />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Raise" }));
    expect(screen.getByRole("alert")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(screen.getByRole("alert")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
