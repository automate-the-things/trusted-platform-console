import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  type ColumnDef,
  type ColumnFiltersState,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
} from "@tanstack/react-table";
import * as React from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { DataTableFacetedFilter } from "./data-table-faceted-filter";

interface Host {
  name: string;
  state: string;
}

const hosts: Host[] = [
  { name: "alpha", state: "running" },
  { name: "bravo", state: "stopped" },
  { name: "charlie", state: "paused" },
  { name: "delta", state: "running" },
];

const columns: ColumnDef<Host>[] = [
  { accessorKey: "name" },
  { accessorKey: "state", filterFn: "arrIncludesSome" },
];

const options = [
  { label: "Running", value: "running" },
  { label: "Stopped", value: "stopped" },
  { label: "Paused", value: "paused" },
];

function HostTable() {
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([]);
  const table = useReactTable({
    data: hosts,
    columns,
    state: { columnFilters },
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });
  return (
    <div>
      <DataTableFacetedFilter column={table.getColumn("state")} title="State" options={options} />
      <ul aria-label="Hosts">
        {table.getRowModel().rows.map((r) => (
          <li key={r.id}>{r.original.name}</li>
        ))}
      </ul>
    </div>
  );
}

// jsdom lacks what the popover and the command list measure with.
const nativeMatches = Element.prototype.matches;
const nativeScrollIntoView = Element.prototype.scrollIntoView;
const NativeResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  Element.prototype.matches = function (this: Element, selector: string) {
    return selector === ":modal" ? false : nativeMatches.call(this, selector);
  };
  Element.prototype.scrollIntoView = function () {};
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterAll(() => {
  Element.prototype.scrollIntoView = nativeScrollIntoView;
  globalThis.ResizeObserver = NativeResizeObserver;
});

afterEach(() => {
  cleanup();
});

function shown(): string[] {
  return screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
}

function trigger(): HTMLElement {
  return screen.getByRole("button", { name: /^State/ });
}

function open() {
  if (trigger().getAttribute("aria-expanded") !== "true") {
    fireEvent.click(trigger());
  }
}

function choose(label: string) {
  open();
  fireEvent.click(screen.getByRole("option", { name: label }));
}

describe("DataTableFacetedFilter", () => {
  it("lists every option and shows every row before a choice", () => {
    render(<HostTable />);
    open();

    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Running", "Stopped", "Paused"]);
    expect(screen.queryByRole("option", { name: "Clear filters" })).toBeNull();
    expect(shown()).toEqual(["alpha", "bravo", "charlie", "delta"]);
  });

  it("shows only the rows of the chosen value and names it on the button", () => {
    render(<HostTable />);
    choose("Running");

    expect(shown()).toEqual(["alpha", "delta"]);
    expect(screen.getByRole("option", { name: "Running" }).getAttribute("aria-selected")).toBe("true");
    expect(trigger().textContent).toContain("Running");
  });

  it("adds a second value to the choice", () => {
    render(<HostTable />);
    choose("Running");
    choose("Paused");

    expect(shown()).toEqual(["alpha", "charlie", "delta"]);
  });

  it("removes a chosen value when it is chosen again", () => {
    render(<HostTable />);
    choose("Running");
    choose("Paused");
    choose("Running");

    expect(shown()).toEqual(["charlie"]);
    expect(screen.getByRole("option", { name: "Running" }).getAttribute("aria-selected")).toBe("false");
  });

  it("shows every row again when the last value is removed", () => {
    render(<HostTable />);
    choose("Stopped");
    choose("Stopped");

    expect(shown()).toEqual(["alpha", "bravo", "charlie", "delta"]);
    expect(screen.queryByRole("option", { name: "Clear filters" })).toBeNull();
  });

  it("counts the values once more than two are chosen", () => {
    render(<HostTable />);
    choose("Running");
    choose("Stopped");
    expect(trigger().textContent).toContain("Running");
    expect(trigger().textContent).toContain("Stopped");

    choose("Paused");
    expect(trigger().textContent).toContain("3 selected");
  });

  it("clears the choice with Clear filters", () => {
    render(<HostTable />);
    choose("Running");
    choose("Paused");

    fireEvent.click(screen.getByRole("option", { name: "Clear filters" }));

    expect(shown()).toEqual(["alpha", "bravo", "charlie", "delta"]);
    expect(trigger().textContent).toBe("State");
  });
});
