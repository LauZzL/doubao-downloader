import { getVideoUrl, getSourceUrlByNodeId } from "@/api/video";
import type { ConvMessage } from "@/types";

export function getSourceDownloadUrl(conv: ConvMessage) {
  if (conv.creation.creation_type === "video") {
    const nodeId = conv.creation.node_id || conv.bot_reply_message_id;
    return getSourceUrlByNodeId(nodeId).catch((error) => {
      if (conv.creation.vid) return getVideoUrl(conv.creation.vid);
      throw error;
    });
  }
  if (conv.source === "aispace") {
    return getSourceUrlByNodeId(conv.creation.node_id || conv.bot_reply_message_id);
  }
  return Promise.resolve(conv.creation.image.image_ori_raw.url);
}
