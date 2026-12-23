import { afterEach, describe, expect, it, vi } from "vitest";
import { getVideoUrl, getSourceUrlByNodeId } from "./video";

afterEach(() => vi.unstubAllGlobals());

function response(data: unknown) {
  return { ok: true, json: async () => data };
}

describe("video download lookup", () => {
  it("requests a node directly without looking up a conversation or homepage", async () => {
    const fetch = vi.fn().mockResolvedValue(response({
      code: 0, data: { download_infos: [{ main_url: "https://example.test/original.mp4" }] },
    }));
    vi.stubGlobal("fetch", fetch);
    expect(await getSourceUrlByNodeId("  9876543210123456789  ")).toBe("https://example.test/original.mp4");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toContain("/get_download_info?");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      requests: [{ node_id: "9876543210123456789" }],
    });
  });

  it("uses get_play_info when the video model endpoint has no result", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ code: 0, data: { results: [] } }))
      .mockResolvedValueOnce(response({
        code: 0,
        data: { original_media_info: { main_url: "https://example.test/video.mp4?lr=watermark&token=keep" } },
      }));
    vi.stubGlobal("fetch", fetch);
    expect(await getVideoUrl("video-key")).toBe("https://example.test/video.mp4?token=keep");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][0]).toBe("/alice/resource/get_video_model");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ params: [{ uri: "video-key" }] });
    expect(fetch.mock.calls[1][0]).toContain("/samantha/media/get_play_info?");
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ key: "video-key" });
  });

  it("decodes the video model fplay URL before trying get_play_info", async () => {
    const fallbackApi = "https://fplay.example.test/video?key_seed=a2V5LXNlZWQ%3D&force_fids=old&logo_type=watermark";
    const videoModel = JSON.stringify({ fallback_api: fallbackApi });
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({
        code: 0,
        data: { results: [{ video_model_result: { video_model: videoModel } }] },
      }))
      .mockResolvedValueOnce(response({
        video_info: { data: { key_seed: "a2V5LXNlZWQ=", video_list: { video_1: { main_url: btoa("1234abcdefghijklmnop") } } } },
      }));
    const decryptedUrl = "https://video.example.test/original.mp4";
    const decryptedBytes = new TextEncoder().encode(decryptedUrl);
    const digest = new Uint8Array(64).buffer;
    vi.stubGlobal("crypto", {
      subtle: {
        digest: vi.fn().mockResolvedValue(digest),
        importKey: vi.fn().mockResolvedValue({}),
        decrypt: vi.fn().mockResolvedValue(decryptedBytes.buffer),
      },
    });
    vi.stubGlobal("fetch", fetch);

    await expect(getVideoUrl("video-key")).resolves.toBe(decryptedUrl);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][0]).toContain("force_fids=b3JpZ2luYWw%3D");
    expect(fetch.mock.calls[1][0]).toContain("codec_type=5");
    expect(fetch.mock.calls[1][0]).not.toContain("logo_type");
    expect(fetch.mock.calls[1][0]).not.toContain("/samantha/media/get_play_info");
  });

  it("rejects an empty ID before making a request", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(getSourceUrlByNodeId("  ")).rejects.toThrow("请输入作品 nodeId");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports permission or deleted-node errors from the API", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ code: 403, message: "无权访问作品" })));
    await expect(getSourceUrlByNodeId("missing")).rejects.toThrow("无权访问作品");
  });

  it("rejects a response with no downloadable URL", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ code: 0, data: { download_infos: [] } })));
    await expect(getSourceUrlByNodeId("node")).rejects.toThrow("获取播放地址失败");
  });
});
