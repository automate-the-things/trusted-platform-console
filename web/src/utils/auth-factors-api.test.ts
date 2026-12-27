import { ErrorCode } from "trusted-platform-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";

import { authFactorsApi, toApiResponse } from "./auth-factors-api";

function answer(status: number, body: string | null) {
  const fetchMock = vi.fn(async () => new Response(body, { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("authFactorsApi answers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("takes an empty 204 to a call without data as a success", async () => {
    answer(204, null);

    expect(await authFactorsApi.remove("u1", "f1")).toEqual({ ok: true, data: undefined });
    answer(204, null);
    expect(await authFactorsApi.relabel("u1", { factor_id: "f1", label: "x" })).toEqual({
      ok: true,
      data: undefined,
    });
    answer(204, null);
    expect(
      await authFactorsApi.setMFAPolicy({ tenant_id: "t1", require_factor_count: 2 })
    ).toEqual({ ok: true, data: undefined });
  });

  it("does not take an empty answer for data", async () => {
    answer(204, null);

    const result = await authFactorsApi.list("u1");

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ status: 204 });
  });

  it("carries the data of a success with a JSON body", async () => {
    const data = { factors: [{ id: "f1" }], total: 1 };
    answer(200, JSON.stringify(data));

    expect(await authFactorsApi.list("u1")).toEqual({ ok: true, data });
  });

  it("reports a success with a broken body as a failure where data is expected", async () => {
    answer(200, "{not json");

    const result = await authFactorsApi.add("u1", { type: "fido2", label: "key" });

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ status: 200 });
  });
});

describe("toApiResponse", () => {
  it("carries the data of a successful result", () => {
    const data = { factors: [], total: 0 };

    expect(toApiResponse({ ok: true, data })).toEqual({ success: true, data });
  });

  it("maps an HTTP failure to the SDK code for its status", () => {
    const response = toApiResponse({ ok: false, error: "no such user", status: 404 });

    expect(response).toEqual({
      success: false,
      error: { code: ErrorCode.NOT_FOUND, message: "no such user", status: 404 },
    });
  });

  it("maps a transport failure to NETWORK_ERROR without a status", () => {
    const response = toApiResponse({ ok: false, error: "Failed to fetch", status: 0 });

    expect(response).toEqual({
      success: false,
      error: { code: ErrorCode.NETWORK_ERROR, message: "Failed to fetch" },
    });
  });
});
