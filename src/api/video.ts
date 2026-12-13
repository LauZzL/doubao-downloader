const GET_VIDEO_INFO_URL = `/samantha/aispace/get_download_info?aid=497858&device_platform=web&samantha_web=1&use-olympus-account=1&version_code=20800&pkg_type=release_version`;
const GET_VIDEO_MODEL_URL = `/alice/resource/get_video_model`;
const GET_PLAY_INFO_URL = `/samantha/media/get_play_info?version_code=20800&language=zh-CN&device_platform=web&aid=497858&real_aid=497858&pkg_type=release_version&samantha_web=1&use-olympus-account=1`;
const FPLAY_KDF_SALT = "TdTC5rgxYgkOUrPHpnM7pByyRiuCmrWKGWs521cXdST0m69/COjWjSanLjfBqVovHwWlGJKu8pSXMrYqOKrdWA==";

async function post(url: string, body: any = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`请求失败：${res.status} ${res.statusText}`);
  }

  const data = await res.json();

  if (data?.code !== undefined && data.code !== 0) {
    throw new Error(data?.message || data?.msg || "接口请求失败");
  }

  return data;
}

/**
 * 通过vid获取视频真实播放地址
 * @param vid 唯一标识
 * @returns main_url 视频地址
 */
export async function getVideoUrl(vid: string | number) {
  const videoId = String(vid).trim();
  if (!videoId) throw new Error("请输入视频 vid");

  try {
    const videoUrl = await getVideoModelUrl(videoId);
    if (videoUrl) return videoUrl;
  } catch {
    // Continue with get_play_info when the video model endpoint is unavailable.
  }

  const data = await post(GET_PLAY_INFO_URL, { key: videoId });
  const mainUrl = data.data?.original_media_info?.main_url;
  if (mainUrl) return sanitizeVideoUrl(mainUrl);
  throw new Error("获取播放地址失败");
}

async function getVideoModelUrl(vid: string) {
  const data = await post(GET_VIDEO_MODEL_URL, { params: [{ uri: vid }] });
  const result = data.data?.results?.[0];
  const videoModel = parseVideoModel(result?.video_model_result?.video_model);
  const fallbackApi = videoModel?.fallback_api;
  if (!fallbackApi) return "";

  return fetchFplayVideoUrl(fallbackApi);
}

function parseVideoModel(value: unknown): Record<string, any> | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

async function fetchFplayVideoUrl(fallbackApi: string) {
  const fallbackUrl = new URL(fallbackApi);
  if (!fallbackUrl.searchParams.has("key_seed")) return "";

  const query = new URLSearchParams(fallbackUrl.searchParams);
  query.delete("logo_type");
  query.delete("force_fids");
  const candidates = [
    { force_fids: btoa("original"), codec_type: "5" },
    { codec_type: "1" },
  ];

  for (const candidate of candidates) {
    const requestUrl = new URL(fallbackUrl);
    const params = new URLSearchParams(query);
    for (const [key, value] of Object.entries(candidate)) params.set(key, value);
    requestUrl.search = params.toString();

    try {
      const response = await fetch(requestUrl.toString());
      if (!response.ok) continue;
      const data = await response.json();
      const videoInfo = data?.video_info?.data;
      const keySeed = videoInfo?.key_seed;
      if (!keySeed) continue;

      const videoList = videoInfo.video_list;
      if (!videoList || typeof videoList !== "object") continue;
      for (const video of Object.values(videoList) as Record<string, any>[]) {
        for (const key of ["main_url", "backup_url_1"]) {
          const url = await decipherFplayUrl(video?.[key], keySeed);
          if (url) return url;
        }
      }
    } catch {
      // Try the next supported fplay query variant.
    }
  }

  return "";
}

async function decipherFplayUrl(encodedUrl: unknown, keySeed: unknown) {
  if (typeof encodedUrl !== "string" || typeof keySeed !== "string") return "";
  try {
    const encrypted = decodeBase64(encodedUrl);
    const seed = decodeBase64(keySeed);
    const ciphertext = encrypted.slice(4);
    if (!ciphertext.length || ciphertext.length % 16 !== 0) return "";

    const seedHash = await crypto.subtle.digest("SHA-512", seed);
    const salt = decodeBase64(FPLAY_KDF_SALT);
    const keyMaterial = new Uint8Array(seedHash.byteLength + salt.length);
    keyMaterial.set(new Uint8Array(seedHash));
    keyMaterial.set(salt, seedHash.byteLength);
    const derived = new Uint8Array(await crypto.subtle.digest("SHA-512", keyMaterial));
    const key = await crypto.subtle.importKey("raw", derived.slice(0, 16), "AES-CBC", false, ["decrypt"]);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-CBC", iv: derived.slice(16, 32) },
      key,
      ciphertext,
    );
    return new TextDecoder().decode(decrypted).trim();
  } catch {
    return "";
  }
}

function decodeBase64(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function sanitizeVideoUrl(url: string) {
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete("lr");
    parsed.searchParams.delete("logo_type");
    parsed.searchParams.delete("download");
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Resolve an existing creation node without needing its conversation or vid. */
export async function getSourceUrlByNodeId(nodeId: string | number) {
  const node_id = typeof nodeId === "string" ? nodeId.trim() : nodeId;
  if (!node_id) throw new Error("请输入作品 nodeId");

  const data = await post(GET_VIDEO_INFO_URL, {
    requests: [{ node_id }],
  });

  const mainUrl = data.data?.download_infos?.[0]?.main_url;

  if (mainUrl) return mainUrl;
  throw new Error("获取播放地址失败");
}
