import { getVideoUrl, getSourceUrlByNodeId } from "@/api/video";
import type { ConvMessage } from "@/types";

export function getSourceDownloadUrl(conv: ConvMessage) {
  if (conv.creation.creation_type === "video") {
    if (conv.creation.vid) return getVideoUrl(conv.creation.vid);
    if (conv.source === "aispace") {
      return getSourceUrlByNodeId(conv.creation.node_id || conv.bot_reply_message_id);
    }
    throw new Error("缺少视频 vid");
  }
  if (conv.source === "aispace") {
    return getSourceUrlByNodeId(conv.creation.node_id || conv.bot_reply_message_id);
  }
  return Promise.resolve(conv.creation.image.image_ori_raw.url);
}
