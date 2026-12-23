import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("streamsaver", () => ({ default: { createWriteStream: vi.fn() } }));
vi.mock("file-saver", () => ({ default: vi.fn() }));

import { useDownload } from "./use-download";

afterEach(() => vi.unstubAllGlobals());

describe("useDownload CORS requests", () => {
  const downloadImage = {
    conversation_id: "conversation",
    message_id: "message",
    key: "video",
    url: "https://video.example.test/video.mp4",
    filename: "video.mp4",
  };

  it("does not request cache directives that trigger a CDN preflight", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useDownload());
    await act(async () => {
      await result.current.download([downloadImage]);
    });

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(downloadImage.url, {
      method: "GET",
      mode: "cors",
    });
  });

  it("includes the CDN response body and trace ID in a download error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        headers: new Headers({ "x-tt-logid": "trace-id" }),
        text: async () => "CDN rejected the request",
      }),
    );
    const { result } = renderHook(() => useDownload());

    await act(async () => {
      await expect(result.current.download([downloadImage])).rejects.toThrow(
        "下载失败: 403 Forbidden\nCDN trace ID: trace-id\n响应内容: CDN rejected the request",
      );
    });

    expect(result.current.error?.message).toContain(
      "CDN trace ID: trace-id",
    );
    expect(result.current.error?.message).toContain(
      "响应内容: CDN rejected the request",
    );
    expect(result.current.isDownloading).toBe(false);
  });
});
