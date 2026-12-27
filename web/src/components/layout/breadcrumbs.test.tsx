import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
}));

import { Breadcrumbs } from "./breadcrumbs";

afterEach(() => {
  cleanup();
});

function trail(): HTMLElement {
  return screen.getByRole("navigation", { name: "Breadcrumb" });
}

describe("Breadcrumbs", () => {
  it("shows nothing on the home page", () => {
    pathname = "/";
    const { container } = render(<Breadcrumbs />);
    expect(container.childElementCount).toBe(0);
  });

  it("links Home and each parent, and shows the current page as text", () => {
    pathname = "/devices/templates/42";
    render(<Breadcrumbs />);

    const links = within(trail()).getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Home", "/"],
      ["Devices", "/devices"],
      ["Templates", "/devices/templates"],
    ]);
    expect(within(trail()).getByText("42").closest("a")).toBeNull();
  });

  it("writes the known acronyms in capitals", () => {
    pathname = "/iam/ca/kms/sdn/dns/pxe/vm/vms/api";
    render(<Breadcrumbs />);

    const names = within(trail()).getAllByRole("link").map((l) => l.textContent);
    expect(names).toEqual(["Home", "IAM", "CA", "KMS", "SDN", "DNS", "PXE", "VM", "VMS"]);
    expect(within(trail()).getByText("API")).toBeTruthy();
  });

  it("turns hyphens and underscores into spaces and capitalises each word", () => {
    pathname = "/networking/proxy-pools/edge_gateway";
    render(<Breadcrumbs />);

    expect(within(trail()).getByRole("link", { name: "Proxy Pools" }).getAttribute("href")).toBe("/networking/proxy-pools");
    expect(within(trail()).getByText("Edge Gateway")).toBeTruthy();
  });
});
