import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #16: the sign-in page offers the methods the server and the browser can
// use, says why certificate sign-in is not on offer, stores the session a
// ceremony issues and opens the page the operator was headed for.

const push = vi.fn();
let search = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => search,
}));

const startAuthentication = vi.fn();
vi.mock("@simplewebauthn/browser", () => ({
  startAuthentication: (...args: unknown[]) => startAuthentication(...args),
}));

import LoginPage from "./page";

type Reply = { status: number; body?: unknown } | Error;

interface Sent {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
}

// stubServer answers each "METHOD /path" with a canned reply and records
// every request the page sent.
function stubServer(routes: Record<string, Reply>): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = (init?.method ?? "GET").toUpperCase();
      sent.push({
        method,
        path: url.pathname,
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      });
      const reply = routes[`${method} ${url.pathname}`] ?? { status: 404, body: { error: "no route" } };
      if (reply instanceof Error) throw reply;
      return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
        status: reply.status,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  return sent;
}

const PROBE = "HEAD /api/v1/auth/mtls/probe";
const MTLS_LOGIN = "POST /api/v1/login";
const BEGIN = "POST /api/v1/webauthn/login/begin";
const FINISH = "POST /api/v1/webauthn/login/finish";

const session = { success: true, payload: { bearer: "bearer-1", expiresAt: "2099-01-01T00:00:00Z" } };

function withPasskeys(on: boolean) {
  if (on) {
    vi.stubGlobal("PublicKeyCredential", function PublicKeyCredential() {});
  } else {
    // jsdom has no WebAuthn; make sure no earlier test left one behind.
    Reflect.deleteProperty(window, "PublicKeyCredential");
  }
}

function jwtCookie(): string | undefined {
  return document.cookie
    .split("; ")
    .find((c) => c.startsWith("jwt="))
    ?.slice("jwt=".length);
}

beforeEach(() => {
  push.mockReset();
  startAuthentication.mockReset();
  search = new URLSearchParams();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = "jwt=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  document.cookie = "refresh=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("LoginPage methods", () => {
  it("says it is detecting the methods until the probe answers", async () => {
    withPasskeys(false);
    stubServer({ [PROBE]: { status: 404 } });
    render(<LoginPage />);
    expect(screen.getByText(/Detecting available sign-in methods/)).toBeTruthy();
    await screen.findByTestId("mtls-unavailable-reason");
    expect(screen.queryByText(/Detecting available sign-in methods/)).toBeNull();
  });

  it("offers one Sign in button when only the certificate is accepted", async () => {
    withPasskeys(false);
    stubServer({ [PROBE]: { status: 200 } });
    render(<LoginPage />);

    const button = (await screen.findByRole("button", { name: "Sign in" })) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(screen.queryByRole("button", { name: /Sign in with mTLS/ })).toBeNull();
    expect(screen.queryByTestId("mtls-unavailable-reason")).toBeNull();
  });

  it("offers one Sign in button when only passkeys are available", async () => {
    withPasskeys(true);
    stubServer({ [PROBE]: { status: 404 } });
    render(<LoginPage />);

    expect(await screen.findByRole("button", { name: "Sign in" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Sign in with FIDO2/ })).toBeNull();
  });

  it("offers each method, and PIV only through the desktop app, when both are available", async () => {
    withPasskeys(true);
    stubServer({ [PROBE]: { status: 200 } });
    render(<LoginPage />);

    const mtls = (await screen.findByRole("button", { name: "Sign in with mTLS certificate" })) as HTMLButtonElement;
    const fido = screen.getByRole("button", { name: "Sign in with FIDO2 / passkey" }) as HTMLButtonElement;
    const piv = screen.getByRole("button", { name: "PIV smartcard — use desktop app" }) as HTMLButtonElement;
    expect(mtls.disabled).toBe(false);
    expect(fido.disabled).toBe(false);
    expect(piv.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
  });

  it("offers no method when neither is available", async () => {
    withPasskeys(false);
    stubServer({ [PROBE]: { status: 401 } });
    render(<LoginPage />);

    const mtls = (await screen.findByRole("button", { name: "mTLS not available — no client cert loaded" })) as HTMLButtonElement;
    const fido = screen.getByRole("button", { name: "FIDO2 not available on this device" }) as HTMLButtonElement;
    expect(mtls.disabled).toBe(true);
    expect(fido.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
  });
});

describe("LoginPage certificate reason", () => {
  it.each<[string, Reply, string]>([
    ["the platform has no certificate sign-in", { status: 404 }, "Certificate sign-in is not available on this platform. Nothing is wrong with your certificate."],
    ["no certificate was presented", { status: 401 }, "Certificate sign-in is available, but your browser presented no client certificate the platform accepts."],
    ["the certificate was refused", { status: 403 }, "Certificate sign-in is available, but your browser presented no client certificate the platform accepts."],
    ["the probe answered an error", { status: 500 }, "Certificate sign-in could not be checked: the probe returned HTTP 500."],
    ["the probe failed", new Error("network down"), "Certificate sign-in could not be checked: network down."],
  ])("explains when %s", async (_case, reply, message) => {
    withPasskeys(true);
    stubServer({ [PROBE]: reply });
    render(<LoginPage />);

    expect((await screen.findByTestId("mtls-unavailable-reason")).textContent).toBe(message);
  });
});

describe("LoginPage sign-in", () => {
  it("stores the session a certificate sign-in issues and opens the dashboard", async () => {
    withPasskeys(false);
    const sent = stubServer({ [PROBE]: { status: 200 }, [MTLS_LOGIN]: { status: 200, body: session } });
    render(<LoginPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
    expect(jwtCookie()).toBe("bearer-1");
    expect(sent.some((r) => r.method === "POST" && r.path === "/api/v1/login" && r.body === undefined)).toBe(true);
  });

  it("opens the page named in the redirect parameter after signing in", async () => {
    search = new URLSearchParams("redirect=/kms");
    withPasskeys(false);
    stubServer({ [PROBE]: { status: 200 }, [MTLS_LOGIN]: { status: 200, body: session } });
    render(<LoginPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/kms"));
  });

  it("shows the server's message when it refuses a certificate sign-in", async () => {
    withPasskeys(false);
    stubServer({ [PROBE]: { status: 200 }, [MTLS_LOGIN]: { status: 401, body: { error: "certificate revoked" } } });
    render(<LoginPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("certificate revoked")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    expect(jwtCookie()).toBeUndefined();
  });

  it("refuses an answer that carries no session", async () => {
    withPasskeys(false);
    stubServer({ [PROBE]: { status: 200 }, [MTLS_LOGIN]: { status: 200, body: { success: false } } });
    render(<LoginPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("mTLS login failed")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it("runs the passkey ceremony, sends the assertion with its session id and opens the dashboard", async () => {
    withPasskeys(true);
    const publicKey = { challenge: "Y2hhbGxlbmdl", rpId: "localhost" };
    const assertion = { id: "cred-1", type: "public-key" };
    startAuthentication.mockResolvedValue(assertion);
    const sent = stubServer({
      [PROBE]: { status: 404 },
      [BEGIN]: { status: 200, body: { publicKey, session_id: "ceremony-1" } },
      [FINISH]: { status: 200, body: session },
    });
    render(<LoginPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
    expect(startAuthentication).toHaveBeenCalledWith({ optionsJSON: publicKey });
    const finish = sent.find((r) => r.path === "/api/v1/webauthn/login/finish");
    expect(finish?.headers["X-Session-Id"]).toBe("ceremony-1");
    expect(finish?.body).toEqual(assertion);
    expect(jwtCookie()).toBe("bearer-1");
  });

  it("shows the server's message when it refuses the passkey", async () => {
    withPasskeys(true);
    startAuthentication.mockResolvedValue({ id: "cred-1" });
    stubServer({
      [PROBE]: { status: 404 },
      [BEGIN]: { status: 200, body: { publicKey: { challenge: "Yw" }, session_id: "ceremony-1" } },
      [FINISH]: { status: 401, body: { error: "unknown credential" } },
    });
    render(<LoginPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("unknown credential")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it("starts the passkey ceremony from Other device", async () => {
    withPasskeys(false);
    const sent = stubServer({ [PROBE]: { status: 404 }, [BEGIN]: { status: 503, body: { error: "ceremony unavailable" } } });
    render(<LoginPage />);

    await screen.findByTestId("mtls-unavailable-reason");
    fireEvent.click(screen.getByRole("button", { name: "Use a security key on another device" }));

    expect(await screen.findByText("ceremony unavailable")).toBeTruthy();
    expect(sent.some((r) => r.path === "/api/v1/webauthn/login/begin")).toBe(true);
  });
});
