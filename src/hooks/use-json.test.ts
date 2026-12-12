import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractAispaceCreations, isAispaceResponse, useJson } from "./use-json";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("aispace creation extraction", () => {
  it("recognizes paginated responses when node_info is null", () => {
    expect(isAispaceResponse({
      data: {
        node_info: null,
        children: [{ id: "page-2-node", node_type: 4 }],
        path: [{ name: "我的创作", content: { directory_type: 5 } }],
      },
    })).toBe(true);
    expect(isAispaceResponse({ data: { children: [{ id: "other-node" }] } })).toBe(false);
  });

  it("maps image and video children into independent ConvMessages", () => {
    const messages = extractAispaceCreations([
      {
        id: "image-node",
        name: "image.png",
        key: "image-key",
        node_type: 4,
        conversation_id: "image-conversation",
        create_time: 100,
        node_cover: { thumbnail_view: { cover_url: "https://example.test/image.jpg" } },
      },
      {
        id: "video-node",
        name: "video.mp4",
        key: "video-vid",
        node_type: 6,
        conversation_id: "video-conversation",
        create_time: 200,
        node_cover: { list_view: { cover_url: "https://example.test/video.jpg" } },
      },
    ]);

    expect(messages).toEqual([
      expect.objectContaining({
        source: "aispace",
        message_id: "image-node",
        conversation_id: "image-conversation",
        create_time: 100000,
        creation: expect.objectContaining({
          creation_type: "image",
          image: expect.objectContaining({
            key: "image-key",
            image_ori_raw: { url: "https://example.test/image.jpg" },
          }),
        }),
      }),
      expect.objectContaining({
        source: "aispace",
        message_id: "video-node",
        conversation_id: "video-conversation",
        create_time: 200000,
        creation: expect.objectContaining({
          creation_type: "video",
          vid: "video-vid",
          node_id: "video-node",
          image: expect.objectContaining({
            key: "video-vid",
            image_ori_raw: { url: "https://example.test/video.jpg" },
          }),
        }),
      }),
    ]);
  });
});

describe("conversation rich media extraction", () => {
  it.each(["array", "object"])("captures cloud images from %s downlink collections", (shape) => {
    const collection = (items: any[]) => shape === "array"
      ? items
      : Object.fromEntries(items.map((item, index) => [index, item]));
    const callback = vi.fn();
    const { unmount } = renderHook(() => useJson({ callback, showRaw: false }));
    try {
      const media = [1, 2].map((index) => ({
        creation: {
          id: `creation-${index}`,
          image: {
            key: `image-${index}`,
            image_ori_raw: { url: `https://example.test/raw-${index}.png` },
            image_thumb: { url: "https://example.test/thumb.png" },
          },
        },
      }));
      const message = {
        message_id: "history-message",
        conversation_id: "history-conversation",
        bot_reply_message_id: "reply",
        index_in_conv: "8",
        create_time: "1791616320",
        tts_content: '{"text":"生成图片"}',
        content_block: collection([
          { content: { gen_image_block: { images: collection([{ full_size_url: ["https://example.test/other.png"] }]) } } },
          { block_type: 10084, content: { rich_media_layout_block: { media: collection(media) } } },
        ]),
      };
      const response = { downlink_body: { pull_singe_chain_downlink_body: { messages: collection([message]) } } };
      act(() => { JSON.parse(JSON.stringify(response)); });
      expect(callback.mock.calls[0][0]).toEqual([1, 2].map((index) => expect.objectContaining({
        message_id: `history-message_creation-${index}`,
        conversation_id: "history-conversation",
        bot_reply_message_id: "reply",
        index_in_conv: 8,
        create_time: 1791616320000,
        tts_content: "生成图片",
        creation: {
          creation_type: "image",
          image: { key: `image-${index}`, image_ori_raw: { url: `https://example.test/raw-${index}.png` }, gen_params: "" },
        },
      })));
      // Replaying history and the equivalent live patch must not duplicate images.
      act(() => {
        JSON.parse(JSON.stringify(response));
        JSON.parse(JSON.stringify({ message_id: message.message_id, patch_op: [{ patch_value: { content_block: message.content_block } }] }));
      });
      expect(callback.mock.calls.slice(1).flatMap(([items]) => items)).toEqual([]);
    } finally {
      unmount();
    }
  });

  it("captures a later image in an already seen message and still applies showRaw on replay", () => {
    const callback = vi.fn();
    const { unmount } = renderHook(() => useJson({ callback }));
    try {
      const image: any = { key: "late-image", image_thumb: { url: "https://example.test/thumb.png" } };
      const block = { block_type: 10084, content: { rich_media_layout_block: { media: [{ creation: { id: "late-creation", image } }] } } };
      const response = { messages: [{ message_id: "late-message", content_block: [block] }] };
      act(() => { JSON.parse(JSON.stringify(response)); });
      expect(callback.mock.calls[0][0].filter((item: any) => item.creation)).toEqual([]);
      image.image_ori_raw = { url: "https://example.test/raw.png" };
      let parsed: any;
      act(() => {
        JSON.parse(JSON.stringify(response));
        parsed = JSON.parse(JSON.stringify(response));
      });
      expect(callback.mock.calls[1][0]).toEqual([expect.objectContaining({ message_id: "late-message_late-creation" })]);
      expect(callback.mock.calls[2][0]).toEqual([]);
      expect(parsed.messages[0].content_block[0].content.rich_media_layout_block.media[0].creation.image.image_thumb.url).toBe(image.image_ori_raw.url);
    } finally {
      unmount();
    }
  });

  it("captures video resources from downlink messages by vid without using download_url", () => {
    const callback = vi.fn();
    const { unmount } = renderHook(() => useJson({ callback }));
    const response = {
      cmd: 3100,
      downlink_body: {
        pull_singe_chain_downlink_body: {
          messages: [
            {
              conversation_id: "conversation-1",
              message_id: "message-1",
              index_in_conv: "8",
              create_time: "1791616320",
              bot_reply_message_id: "reply-1",
              tts_content: "Video generated",
              content_block: [
                {
                  block_type: 10084,
                  content: {
                    rich_media_layout_block: {
                      media: [
                        {
                          type: 6,
                          creation: {
                            type: 2,
                            video: {
                              vid: "video-vid",
                              download_url: "https://example.test/direct.mp4",
                              cover: {
                                key: "video-cover-key",
                                image_thumb: { url: "https://example.test/cover.jpg" },
                              },
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              ],
            },
          ],
        },
      },
    };

    act(() => {
      JSON.parse(JSON.stringify(response));
    });

    expect(callback).toHaveBeenCalledWith([
      {
        source: "conversation",
        index_in_conv: 8,
        bot_reply_message_id: "reply-1",
        tts_content: "Video generated",
        conversation_id: "conversation-1",
        message_id: "message-1",
        create_time: 1791616320000,
        creation: {
          creation_type: "video",
          vid: "video-vid",
          image: {
            key: "video-cover-key",
            image_ori_raw: { url: "https://example.test/cover.jpg" },
            gen_params: "",
          },
        },
      },
    ]);
    expect(JSON.stringify(callback.mock.calls[0][0])).not.toContain("direct.mp4");
    unmount();
  });

  it("captures cloud computer images from patch operations using image_ori_raw", () => {
    const callback = vi.fn();
    const { unmount } = renderHook(() => useJson({ callback }));
    const response = {
      message_id: "cloud-message",
      patch_op: [
        {
          patch_object: 1,
          patch_type: 1,
          patch_value: {
            content_block: [
              {
                block_type: 10084,
                block_id: "cloud-block",
                content: {
                  rich_media_layout_block: {
                    media: [
                      {
                        type: 6,
                        creation: {
                          type: 1,
                          id: "cloud-creation-1",
                          image: {
                            key: "tos/image-1.png",
                            image_thumb: { url: "https://example.test/thumb.png" },
                            image_ori: { url: "https://example.test/ori.png" },
                            image_preview: { url: "https://example.test/preview.png" },
                            image_ori_raw: { url: "https://example.test/raw-1.png" },
                          },
                        },
                      },
                      {
                        type: 6,
                        creation: {
                          type: 1,
                          id: "cloud-creation-2",
                          image: {
                            key: "tos/image-2.png",
                            image_ori_raw: { url: "https://example.test/raw-2.png" },
                          },
                        },
                      },
                    ],
                  },
                },
              },
            ],
          },
        },
      ],
    };

    act(() => {
      JSON.parse(JSON.stringify(response));
      JSON.parse(JSON.stringify(response));
    });

    const extracted = callback.mock.calls[0][0];
    expect(extracted).toHaveLength(2);
    expect(extracted).toEqual([
      expect.objectContaining({
        source: "conversation",
        message_id: "cloud-message_cloud-creation-1",
        bot_reply_message_id: "cloud-block",
        tts_content: "云电脑生成",
        creation: expect.objectContaining({
          creation_type: "image",
          image: expect.objectContaining({
            key: "tos/image-1.png",
            image_ori_raw: { url: "https://example.test/raw-1.png" },
            gen_params: "",
          }),
        }),
      }),
      expect.objectContaining({
        message_id: "cloud-message_cloud-creation-2",
        creation: expect.objectContaining({
          image: expect.objectContaining({
            image_ori_raw: { url: "https://example.test/raw-2.png" },
          }),
        }),
      }),
    ]);
    expect(callback.mock.calls[1][0]).toEqual([]);
    unmount();
  });
});
