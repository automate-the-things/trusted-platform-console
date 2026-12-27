import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformClient, PlatformProvider } from "trusted-platform-sdk";

// #13: text in any language is written to an NV index as its UTF-8 bytes,
// never cut, and reads back unchanged. The page runs on a stubbed fetch, so
// the write tests check the request body.

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));

vi.mock("@/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks")>()),
  useToast: () => ({ toast }),
}));

vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import TPMNVRAMPage from "./page";

const SIZE = 6;
const info = {
  capabilities: [],
  nvIndexes: [{ handle: 0x01500001, type: "ordinary", size: SIZE, authRead: true, authWrite: true }],
};

const fetchMock = vi.fn<typeof fetch>();
let stored = "";

function answer(payload: unknown): Response {
  return new Response(JSON.stringify({ code: 200, error: "", success: true, payload }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

/** The parsed bodies of the page's writes. */
function writes(): Array<{ data?: string }> {
  return fetchMock.mock.calls
    .filter(([, init]) => init?.method === "PUT")
    .map(([, init]) => JSON.parse(String(init?.body)));
}

async function open(title: "Read" | "Write"): Promise<HTMLElement> {
  const client = new PlatformClient({
    baseUrl: "https://platform.test/api",
    fetch: fetchMock,
    retry: { maxRetries: 0 },
  });
  render(
    <PlatformProvider client={client}>
      <TPMNVRAMPage />
    </PlatformProvider>
  );
  fireEvent.click(await screen.findByTitle(title));
  return screen.findByRole("dialog");
}

function type(dialog: HTMLElement, text: string) {
  fireEvent.change(within(dialog).getByPlaceholderText("payload bytes…"), { target: { value: text } });
}

beforeEach(() => {
  toast.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    if (String(input).endsWith("/tpm/info")) return Promise.resolve(answer(info));
    return Promise.resolve(answer(init?.method === "PUT" ? { status: {} } : { data: stored }));
  });
});

afterEach(() => {
  cleanup();
});

describe("TPMNVRAMPage write", () => {
  it.each([
    ["é", "w6k=", 2],
    ["漢字", "5ryi5a2X", 6],
    ["€", "4oKs", 3],
    ["😀", "8J+YgA==", 4],
  ])("writes %s as its UTF-8 bytes and counts them", async (text, b64, bytes) => {
    const dialog = await open("Write");
    type(dialog, text);
    expect(within(dialog).getByText(`${bytes} / ${SIZE} bytes`)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Write" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(writes().map((w) => w.data)).toEqual([b64]);
    expect(toast.mock.calls[0][0].description).toContain(`${bytes} bytes`);
  });

  it("refuses text larger than the index and sends nothing", async () => {
    const dialog = await open("Write");
    // Three characters, seven bytes.
    type(dialog, "漢字a");
    fireEvent.click(within(dialog).getByRole("button", { name: "Write" }));

    expect(await within(dialog).findByText(/7 bytes.*holds 6/)).toBeTruthy();
    expect(writes()).toEqual([]);
    expect(toast).not.toHaveBeenCalled();
    expect(within(dialog).getByDisplayValue("漢字a")).toBeTruthy();
  });

  it("says that larger text is refused, not cut", async () => {
    const dialog = await open("Write");
    expect(within(dialog).getByText(/larger text is refused/i)).toBeTruthy();
    expect(within(dialog).queryByText(/truncated/)).toBeNull();
  });
});

describe("TPMNVRAMPage read", () => {
  async function read(bytes: string): Promise<HTMLElement> {
    stored = btoa(bytes);
    const dialog = await open("Read");
    fireEvent.click(within(dialog).getByRole("button", { name: "Read" }));
    await within(dialog).findByText("Hex");
    return dialog;
  }

  it("shows UTF-8 that fills the index as text", async () => {
    const dialog = await read("\xe6\xbc\xa2\xe5\xad\x97");
    expect(within(dialog).getByText("漢字")).toBeTruthy();
    expect(within(dialog).getByText("e6bc a2e5 ad97")).toBeTruthy();
  });

  it.each([
    ["0xFF", "\xff", "c3a9 ffff ffff"],
    ["0x00", "\x00", "c3a9 0000 0000"],
  ])("shows only the text when %s filler follows it, and every byte as hex", async (_name, filler, hex) => {
    const dialog = await read("\xc3\xa9" + filler.repeat(4));
    expect(within(dialog).getByText("é")).toBeTruthy();
    expect(within(dialog).getByText(hex)).toBeTruthy();
  });

  it("keeps bytes that are not UTF-8 as hex and replaces none", async () => {
    const dialog = await read("caf\xe9\xff\xff");
    expect(within(dialog).getByText("6361 66e9 ffff")).toBeTruthy();
    expect(within(dialog).getByText(/not valid UTF-8 text/)).toBeTruthy();
    expect(dialog.textContent).not.toContain("\ufffd");
    expect(dialog.textContent).not.toContain("caf.");
  });
});
