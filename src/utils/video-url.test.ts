import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConvMessage } from "@/types";

const mocks = vi.hoisted(() => ({ getVideoUrl: vi.fn(), getSourceUrlByNodeId: vi.fn() }));
vi.mock("@/api/video", () => mocks);

import { getSourceDownloadUrl } from "./video-url";

beforeEach(() => vi.clearAllMocks());

const video = (source?: ConvMessage["source"]): ConvMessage => ({
  source,
  index_in_conv: 0,
  bot_reply_message_id: "node-id",
  tts_content: "video",
  conversation_id: "conversation",
  message_id: "message",
  create_time: 1,
  creation: {
    creation_type: "video",
    vid: "video-vid",
    node_id: "node-id",
    image: { image_ori_raw: { url: "https://example.test/cover.jpg" }, key: "video", gen_params: "" },
  },
});

describe("video download URL lookup", () => {
  it("uses the node ID lookup first for videos with a vid", async () => {
    mocks.getSourceUrlByNodeId.mockResolvedValue("https://example.test/node.mp4");

    await expect(getSourceDownloadUrl(video("aispace"))).resolves.toBe("https://example.test/node.mp4");
    expect(mocks.getSourceUrlByNodeId).toHaveBeenCalledWith("node-id");
    expect(mocks.getVideoUrl).not.toHaveBeenCalled();
  });

  it("falls back to the video parser when node ID lookup fails", async () => {
    mocks.getSourceUrlByNodeId.mockRejectedValue(new Error("node lookup failed"));
    mocks.getVideoUrl.mockResolvedValue("https://example.test/conversation.mp4");

    await expect(getSourceDownloadUrl(video("conversation"))).resolves.toBe("https://example.test/conversation.mp4");
    expect(mocks.getSourceUrlByNodeId).toHaveBeenCalledWith("node-id");
    expect(mocks.getVideoUrl).toHaveBeenCalledWith("video-vid");
  });

  it("uses the aispace node ID for aispace images", async () => {
    mocks.getSourceUrlByNodeId.mockResolvedValue("https://example.test/aispace.png");
    const image = { ...video("aispace"), creation: { ...video("aispace").creation, creation_type: "image" as const } };

    await expect(getSourceDownloadUrl(image)).resolves.toBe("https://example.test/aispace.png");
    expect(mocks.getSourceUrlByNodeId).toHaveBeenCalledWith("node-id");
  });

  it("uses the node ID lookup for a video without a vid", async () => {
    mocks.getSourceUrlByNodeId.mockResolvedValue("https://example.test/aispace.mp4");
    const conv = video("aispace");
    conv.creation.vid = undefined;

    await expect(getSourceDownloadUrl(conv)).resolves.toBe("https://example.test/aispace.mp4");
    expect(mocks.getSourceUrlByNodeId).toHaveBeenCalledWith("node-id");
    expect(mocks.getVideoUrl).not.toHaveBeenCalled();
  });

  it("preserves the node lookup error when a video has no vid", async () => {
    mocks.getSourceUrlByNodeId.mockRejectedValue(new Error("node lookup failed"));
    const conv = video("aispace");
    conv.creation.vid = undefined;

    await expect(getSourceDownloadUrl(conv)).rejects.toThrow("node lookup failed");
    expect(mocks.getVideoUrl).not.toHaveBeenCalled();
  });
});
