import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ColumnDef, getCoreRowModel, getPaginationRowModel, useReactTable } from "@tanstack/react-table";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { DataTablePagination } from "./data-table-pagination";

interface Host {
  name: string;
}

const hosts: Host[] = Array.from({ length: 25 }, (_, i) => ({ name: `host-${i + 1}` }));
const columns: ColumnDef<Host>[] = [{ accessorKey: "name" }];

function HostTable({ data = hosts, pageSizeOptions }: { data?: Host[]; pageSizeOptions?: number[] }) {
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });
  return (
    <div>
      <ul aria-label="Hosts">
        {table.getRowModel().rows.map((r) => (
          <li key={r.id}>{r.original.name}</li>
        ))}
      </ul>
      <DataTablePagination table={table} pageSizeOptions={pageSizeOptions} />
    </div>
  );
}

// jsdom lacks what the page-size select measures and captures with.
const nativeMatches = Element.prototype.matches;
const nativeScrollIntoView = Element.prototype.scrollIntoView;
const nativeHasPointerCapture = Element.prototype.hasPointerCapture;
const nativeReleasePointerCapture = Element.prototype.releasePointerCapture;

beforeAll(() => {
  Element.prototype.matches = function (this: Element, selector: string) {
    return selector === ":modal" ? false : nativeMatches.call(this, selector);
  };
  Element.prototype.scrollIntoView = function () {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
});

afterAll(() => {
  Element.prototype.scrollIntoView = nativeScrollIntoView;
  Element.prototype.hasPointerCapture = nativeHasPointerCapture;
  Element.prototype.releasePointerCapture = nativeReleasePointerCapture;
});

afterEach(() => {
  cleanup();
});

function button(name: string): HTMLButtonElement {
  return screen.getByRole("button", { name }) as HTMLButtonElement;
}

function rows(): string[] {
  return screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
}

describe("DataTablePagination", () => {
  it("shows the range and the page on the first page", () => {
    render(<HostTable />);

    expect(screen.getByText("Showing 1 to 10 of 25 results")).toBeTruthy();
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
    expect(rows()[0]).toBe("host-1");
  });

  it("cannot go back from the first page", () => {
    render(<HostTable />);

    expect(button("Go to first page").disabled).toBe(true);
    expect(button("Go to previous page").disabled).toBe(true);
    expect(button("Go to next page").disabled).toBe(false);
    expect(button("Go to last page").disabled).toBe(false);
  });

  it("moves to the next and the previous page", () => {
    render(<HostTable />);

    fireEvent.click(button("Go to next page"));
    expect(screen.getByText("Showing 11 to 20 of 25 results")).toBeTruthy();
    expect(screen.getByText("Page 2 of 3")).toBeTruthy();
    expect(rows()[0]).toBe("host-11");

    fireEvent.click(button("Go to previous page"));
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
  });

  it("moves to the last page, shows its short range and cannot go further", () => {
    render(<HostTable />);

    fireEvent.click(button("Go to last page"));

    expect(screen.getByText("Showing 21 to 25 of 25 results")).toBeTruthy();
    expect(screen.getByText("Page 3 of 3")).toBeTruthy();
    expect(rows()).toHaveLength(5);
    expect(button("Go to next page").disabled).toBe(true);
    expect(button("Go to last page").disabled).toBe(true);
    expect(button("Go to previous page").disabled).toBe(false);
  });

  it("moves back to the first page", () => {
    render(<HostTable />);

    fireEvent.click(button("Go to last page"));
    fireEvent.click(button("Go to first page"));

    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
    expect(rows()[0]).toBe("host-1");
  });

  it("changes the page size", () => {
    render(<HostTable />);

    const size = screen.getByRole("combobox");
    expect(size.textContent).toBe("10");
    fireEvent.keyDown(size, { key: "Enter" });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["10", "25", "50", "100"]);
    fireEvent.click(screen.getByRole("option", { name: "25" }));

    expect(screen.getByRole("combobox").textContent).toBe("25");
    expect(screen.getByText("Showing 1 to 25 of 25 results")).toBeTruthy();
    expect(screen.getByText("Page 1 of 1")).toBeTruthy();
    expect(rows()).toHaveLength(25);
  });

  it("offers the page sizes it is given", () => {
    render(<HostTable pageSizeOptions={[10, 20]} />);

    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });

    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["10", "20"]);
  });

  it("disables every move when the rows fit on one page", () => {
    render(<HostTable data={hosts.slice(0, 3)} />);

    expect(screen.getByText("Showing 1 to 3 of 3 results")).toBeTruthy();
    expect(screen.getByText("Page 1 of 1")).toBeTruthy();
    for (const name of ["Go to first page", "Go to previous page", "Go to next page", "Go to last page"]) {
      expect(button(name).disabled).toBe(true);
    }
  });
});
