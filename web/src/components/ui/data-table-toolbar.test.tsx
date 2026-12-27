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

import { DataTableToolbar } from "./data-table-toolbar";

interface Host {
  name: string;
  state: string;
}

const hosts: Host[] = [
  { name: "alpha", state: "running" },
  { name: "bravo", state: "stopped" },
  { name: "alpine", state: "stopped" },
];

const columns: ColumnDef<Host>[] = [
  { accessorKey: "name" },
  { accessorKey: "state", filterFn: "arrIncludesSome" },
];

const stateFilter = {
  id: "state",
  title: "State",
  options: [
    { label: "Running", value: "running" },
    { label: "Stopped", value: "stopped" },
  ],
};

function HostTable(props: Omit<React.ComponentProps<typeof DataTableToolbar<Host>>, "table">) {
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
      <DataTableToolbar table={table} {...props} />
      <ul aria-label="Hosts">
        {table.getRowModel().rows.map((r) => (
          <li key={r.id}>{r.original.name}</li>
        ))}
      </ul>
    </div>
  );
}

// jsdom lacks what the filter popover and its command list measure with.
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

describe("DataTableToolbar", () => {
  it("shows no search box without a search column, and no Reset", () => {
    render(<HostTable />);

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
  });

  it("filters the rows by the search column", () => {
    render(<HostTable searchKey="name" searchPlaceholder="Search hosts..." />);

    fireEvent.change(screen.getByPlaceholderText("Search hosts..."), { target: { value: "alp" } });

    expect(shown()).toEqual(["alpha", "alpine"]);
    expect((screen.getByPlaceholderText("Search hosts...") as HTMLInputElement).value).toBe("alp");
  });

  it("names the search box Search... by default", () => {
    render(<HostTable searchKey="name" />);
    expect(screen.getByPlaceholderText("Search...")).toBeTruthy();
  });

  it("offers a filter for each filterable column it finds", () => {
    render(<HostTable filterableColumns={[stateFilter, { id: "missing", title: "Missing", options: [] }]} />);

    expect(screen.getByRole("button", { name: "State" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Missing" })).toBeNull();
  });

  it("filters the rows by a faceted filter", () => {
    render(<HostTable filterableColumns={[stateFilter]} />);

    fireEvent.click(screen.getByRole("button", { name: "State" }));
    fireEvent.click(screen.getByRole("option", { name: "Stopped" }));

    expect(shown()).toEqual(["bravo", "alpine"]);
  });

  it("shows Reset only while filtered, and Reset clears every filter", () => {
    render(<HostTable searchKey="name" filterableColumns={[stateFilter]} />);
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();

    fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: "alp" } });
    fireEvent.click(screen.getByRole("button", { name: "State" }));
    fireEvent.click(screen.getByRole("option", { name: "Stopped" }));
    expect(shown()).toEqual(["alpine"]);

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    expect(shown()).toEqual(["alpha", "bravo", "alpine"]);
    expect((screen.getByPlaceholderText("Search...") as HTMLInputElement).value).toBe("");
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
  });
});
