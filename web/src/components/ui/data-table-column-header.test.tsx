import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ColumnDef, flexRender, getCoreRowModel, getSortedRowModel, useReactTable } from "@tanstack/react-table";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { DataTableColumnHeader } from "./data-table-column-header";

interface Host {
  name: string;
  role: string;
}

const hosts: Host[] = [
  { name: "bravo", role: "edge" },
  { name: "alpha", role: "core" },
  { name: "charlie", role: "edge" },
];

const columns: ColumnDef<Host>[] = [
  { accessorKey: "name", header: ({ column }) => <DataTableColumnHeader column={column} title="Name" /> },
  {
    accessorKey: "role",
    enableSorting: false,
    header: ({ column }) => <DataTableColumnHeader column={column} title="Role" />,
  },
];

function HostTable() {
  const table = useReactTable({
    data: hosts,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  return (
    <table>
      <thead>
        <tr>
          {table.getHeaderGroups()[0].headers.map((h) => (
            <th key={h.id}>{flexRender(h.column.columnDef.header, h.getContext())}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.getRowModel().rows.map((r) => (
          <tr key={r.id}>
            <td>{r.original.name}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// jsdom answers floating-ui's ':modal' probe slowly; nothing here is modal.
const nativeMatches = Element.prototype.matches;

beforeAll(() => {
  Element.prototype.matches = function (this: Element, selector: string) {
    return selector === ":modal" ? false : nativeMatches.call(this, selector);
  };
});


afterEach(() => {
  cleanup();
});

function names(): string[] {
  return screen.getAllByRole("row").slice(1).map((r) => r.textContent ?? "");
}

function sortBy(direction: "Asc" | "Desc") {
  fireEvent.keyDown(screen.getByRole("button", { name: "Name" }), { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitem", { name: direction }));
}

describe("DataTableColumnHeader", () => {
  it("keeps the rows in their order until a sort is chosen", () => {
    render(<HostTable />);
    expect(names()).toEqual(["bravo", "alpha", "charlie"]);
  });

  it("sorts ascending", () => {
    render(<HostTable />);
    sortBy("Asc");
    expect(names()).toEqual(["alpha", "bravo", "charlie"]);
  });

  it("sorts descending", () => {
    render(<HostTable />);
    sortBy("Desc");
    expect(names()).toEqual(["charlie", "bravo", "alpha"]);
  });

  it("switches from descending back to ascending", () => {
    render(<HostTable />);
    sortBy("Desc");
    sortBy("Asc");
    expect(names()).toEqual(["alpha", "bravo", "charlie"]);
  });

  it("shows a column that cannot be sorted as plain text", () => {
    render(<HostTable />);
    expect(screen.getByRole("columnheader", { name: "Role" }).textContent).toBe("Role");
    expect(screen.queryByRole("button", { name: "Role" })).toBeNull();
  });
});
