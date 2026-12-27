import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformClient, PlatformProvider } from "trusted-platform-sdk";

// #2033: the page reads only what the server offers; these tests are about the
// info payload, so every capability is offered (the gate has its own test).
vi.mock("@/hooks/use-capabilities", () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import TPMStatusPage from "./page";

// #325: the page reads GET /api/v1/tpm/info, whose payload is the flat proto
// TPMInfoResponse with `version` spelled as the enum name. These tests drive
// the page through a stubbed fetch, the same boundary the browser crosses.

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const tpmInfo = {
  version: "TPM_VERSION_2_0",
  manufacturer: null,
  capabilities: [],
  pcrBanks: ["PCR_BANK_SHA256"],
  maxNvramSize: 2048,
  isSimulator: false,
  fipsMode: false,
  properties: {},
  nvIndexes: [],
};

/** Answers /tpm/info with the given response and every key probe with 404. */
function routeInfo(info: Response) {
  return (input: RequestInfo | URL) => {
    if (String(input).endsWith("/api/v1/tpm/info")) {
      return Promise.resolve(info);
    }
    return Promise.resolve(jsonResponse(404, { code: 404, error: "not found", success: false }));
  };
}

describe("TPMStatusPage TPM info", () => {
  const fetchMock = vi.fn<typeof fetch>();

  function renderPage() {
    const client = new PlatformClient({
      baseUrl: "https://platform.test/api",
      fetch: fetchMock,
      retry: { maxRetries: 0 },
    });
    return render(
      <PlatformProvider client={client}>
        <TPMStatusPage />
      </PlatformProvider>
    );
  }

  beforeEach(() => {
    fetchMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows the spec version for the server's TPMVersion enum name", async () => {
    fetchMock.mockImplementation(
      routeInfo(jsonResponse(200, { code: 200, error: "", success: true, payload: tpmInfo }))
    );

    renderPage();

    expect(await screen.findByText("TPM 2.0")).toBeTruthy();
    expect(screen.getByText("Available")).toBeTruthy();
    expect(screen.queryByText(/VERSION/)).toBeNull();
  });

  it("shows the server error when no TPM is available", async () => {
    fetchMock.mockImplementation(
      routeInfo(jsonResponse(503, { code: 503, error: "tpm service is not available", success: false }))
    );

    renderPage();

    expect(await screen.findByText("tpm service is not available")).toBeTruthy();
    expect(screen.queryByText("Available")).toBeNull();
  });
});

// #13: a key read that failed says nothing about the key. Only a 404 shows
// that the key is absent, and only then may the page ask for provisioning.
describe("TPMStatusPage key reads", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const KEYS = {
    "/api/v1/tpm/ek": { publicKey: "ek", handle: 0x81010001, algorithm: "RSA" },
    "/api/v1/tpm/srk": { publicKey: "srk", handle: 0x81000001, algorithm: "RSA" },
    "/api/v1/idevid/iak": { keyInfo: { handle: 0x81010002 } },
    "/api/v1/idevid/info": { keyInfo: { handle: 0x81020000 } },
  };
  type KeyPath = keyof typeof KEYS;

  const payload = (body: unknown) => jsonResponse(200, { code: 200, error: "", success: true, payload: body });
  const refusal = (status: number, message: string) => () =>
    jsonResponse(status, { code: status, error: message, success: false });
  const all = (answer: () => Response) =>
    Object.fromEntries(Object.keys(KEYS).map((path) => [path, answer])) as Record<KeyPath, () => Response>;

  /** Answers the info and every key read, except where an override answers. */
  function answer(overrides: Partial<Record<KeyPath, () => Response>> = {}, info: unknown = tpmInfo) {
    fetchMock.mockImplementation(async (input) => {
      const { pathname } = new URL(input instanceof Request ? input.url : String(input));
      const path = pathname.slice(pathname.indexOf("/api/v1/"));
      if (path === "/api/v1/tpm/info") return payload(info);
      return overrides[path as KeyPath]?.() ?? payload(KEYS[path as KeyPath]);
    });
  }

  async function renderPage() {
    const client = new PlatformClient({ baseUrl: "https://platform.test/api", fetch: fetchMock, retry: { maxRetries: 0 } });
    render(
      <PlatformProvider client={client}>
        <TPMStatusPage />
      </PlatformProvider>
    );
    await screen.findByText("TPM 2.0");
  }

  beforeEach(() => {
    fetchMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows each key whose read failed as unknown and does not ask for provisioning", async () => {
    answer(all(refusal(503, "tpm busy")));
    await renderPage();

    for (const name of ["EK", "SRK", "IAK", "IDevID", "Owner"]) {
      expect(await screen.findByText(`${name} unknown`)).toBeTruthy();
      expect(screen.queryByText(`No ${name}`)).toBeNull();
    }
    expect(screen.queryByText("TPM needs provisioning")).toBeNull();
    expect(screen.queryByText("Not Owned")).toBeNull();
    expect(screen.getByText("The key reads did not show whether the TPM is provisioned")).toBeTruthy();
  });

  it("does not take the words of a failure for a missing key", async () => {
    answer({ "/api/v1/tpm/ek": refusal(500, "handle not found in cache") });
    await renderPage();

    expect(await screen.findByText("EK unknown")).toBeTruthy();
    expect(await screen.findByText("SRK Present")).toBeTruthy();
    expect(screen.queryByText("TPM needs provisioning")).toBeNull();
  });

  it("shows a key that answers 404 as absent and asks for provisioning", async () => {
    answer(all(refusal(404, "not found")));
    await renderPage();

    for (const name of ["EK", "SRK", "IAK", "IDevID", "Owner"]) {
      expect(await screen.findByText(`No ${name}`)).toBeTruthy();
    }
    expect(screen.getByText("TPM needs provisioning")).toBeTruthy();
  });

  it("asks for provisioning when one key is absent and the other read failed", async () => {
    answer({ "/api/v1/tpm/ek": refusal(404, "not found"), "/api/v1/tpm/srk": refusal(503, "tpm busy") });
    await renderPage();

    expect(await screen.findByText("No EK")).toBeTruthy();
    expect(await screen.findByText("SRK unknown")).toBeTruthy();
    expect(screen.getByText("TPM needs provisioning")).toBeTruthy();
  });

  it("shows a key as unknown when a refresh could not read it again", async () => {
    answer();
    await renderPage();
    expect(await screen.findByText("EK Present")).toBeTruthy();
    expect(await screen.findByText("TPM is provisioned")).toBeTruthy();

    answer({ "/api/v1/tpm/ek": refusal(503, "tpm busy") });
    fireEvent.click(screen.getByText("Refresh"));

    expect(await screen.findByText("EK unknown")).toBeTruthy();
    expect(screen.queryByText("EK Present")).toBeNull();
    expect(screen.queryByText("TPM is provisioned")).toBeNull();
  });

  it.each([
    ["Unknown", "not sent", {}],
    ["Unknown", "not a number", { info: "Max Auth Failures: none" }],
    ["10", "10", { info: "Max Auth Failures: 10" }],
  ])("shows %s for a failure limit that is %s", async (shown, _sent, properties) => {
    answer({}, { ...tpmInfo, properties });
    await renderPage();

    expect(screen.getByText("Max Auth Failures").nextElementSibling?.textContent).toBe(shown);
  });
});
