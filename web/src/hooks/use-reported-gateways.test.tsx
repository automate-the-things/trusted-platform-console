import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

import { useReportedGateways } from "./use-reported-gateways";

const fetchMock = vi.fn();

function answer(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe("useReportedGateways", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is loading until the first read lands, then shows the gateways", async () => {
    let resolve: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
    const { result } = renderHook(() => useReportedGateways());
    expect(result.current.isLoading).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/gateway/state", { credentials: "include" });
    await act(async () => {
      resolve(answer(200, { payload: { gateways: [{ id: "gw-1" }] } }));
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.gateways).toEqual([{ id: "gw-1" }]);
  });

  it("shows a refused read as an error, and refetch clears it", async () => {
    fetchMock.mockResolvedValueOnce(answer(500, {}));
    const { result } = renderHook(() => useReportedGateways());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe("HTTP 500");
    expect(result.current.gateways).toEqual([]);

    let resolve: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.refetch();
    });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.error).toBeNull();
    await act(async () => {
      resolve(answer(200, { gateways: [{ id: "gw-2" }] }));
      await pending;
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.gateways).toEqual([{ id: "gw-2" }]);
  });

  it("does not read, and is not loading, while disabled; enabling starts a read", async () => {
    const { result, rerender } = renderHook(
      ({ enabled }) => useReportedGateways({ enabled }),
      { initialProps: { enabled: false } }
    );
    expect(result.current.isLoading).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(answer(200, { gateways: [] }));
    rerender({ enabled: true });
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("polls at the refresh interval, and stops when the page is left", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockResolvedValue(answer(200, { gateways: [] }));
      const { unmount } = renderHook(() => useReportedGateways({ refreshMs: 1000 }));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      unmount();
      await vi.advanceTimersByTimeAsync(5000);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
