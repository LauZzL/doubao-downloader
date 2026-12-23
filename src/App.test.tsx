import "fake-indexeddb/auto";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useContext } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConvMessage, Setting } from "@/types";
import App from "./App";
import { db } from "./db";
import { SettingContext } from "./context/SettingContext";

const state = vi.hoisted(() => ({
  settings: undefined as Setting[] | undefined,
  capture: undefined as ((messages: ConvMessage[]) => void) | undefined,
  info: vi.fn(),
  download: vi.fn(),
  sourceUrl: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  useRealSettings: false,
}));

vi.mock("dexie-react-hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("dexie-react-hooks")>();
  return {
    useLiveQuery: (query: () => Promise<Setting[]>, deps: unknown[]) =>
      state.useRealSettings ? actual.useLiveQuery(query, deps) : state.settings,
  };
});
vi.mock("./hooks/use-json", () => ({
  useJson: ({ callback }: { callback: typeof state.capture }) => { state.capture ??= callback; },
}));
vi.mock("./hooks/use-download", () => ({ useDownload: () => ({ download: state.download }) }));
vi.mock("./hooks/use-deleted-media-keys", () => ({ useDeletedMediaKeys: () => new Set() }));
vi.mock("./components/Indicator", () => ({ Indicator: () => null }));
vi.mock("./components/MainPanel/MainPanel", async () => {
  const { useContext } = await import("react");
  const { ConvContext } = await import("./context/ConvContext");
  return { default: () => {
    const { convMessage, handleDownload } = useContext(ConvContext);
    const message = convMessage[0];
    return message ? <button onClick={() => handleDownload([message], { force: true })}>单条重新下载</button> : null;
  } };
});
vi.mock("./components/SettingModal", () => ({ default: () => {
  const { setting, updateSetting } = useContext(SettingContext);
  const preference = setting.find((item) => item.key === "show_capture_notification");
  return <>
    <output data-testid="capture-preference">{String(preference?.value ?? "loading")}</output>
    <button onClick={() => updateSetting({ ...preference, key: "show_capture_notification", value: false })}>关闭捕获通知</button>
  </>;
} }));
vi.mock("./components/ProgressModal", () => ({ default: () => null }));
vi.mock("./api/video", () => ({ getVideoUrl: vi.fn() }));
vi.mock("./utils/video-url", () => ({ getSourceDownloadUrl: state.sourceUrl }));
vi.mock("@douyinfe/semi-ui-19", () => ({
  Button: () => null,
  Typography: Object.assign(() => null, { Text: () => null }),
  Notification: { config: vi.fn(), error: vi.fn(), info: state.info },
  Toast: { success: vi.fn(), error: state.error, warning: state.warning },
}));

function capture(id: string) {
  act(() => state.capture?.([{
    message_id: id,
    creation: { creation_type: "image", image: { key: id } },
  } as ConvMessage]));
}

beforeEach(async () => {
  await db.setting.clear();
  await db.downloaded.clear();
  state.settings = undefined;
  state.capture = undefined;
  state.info.mockClear();
  state.download.mockClear();
  state.sourceUrl.mockReset();
  state.error.mockClear();
  state.warning.mockClear();
  state.useRealSettings = false;
});

describe("redownloading an individual media item", () => {
  it("downloads it again even when its source URL is already recorded", async () => {
    const url = "https://example.test/already-downloaded.png";
    state.settings = [{ key: "skip_downloaded", value: true }];
    state.sourceUrl.mockResolvedValue(url);
    await db.downloaded.add({ url });

    render(<App />);
    act(() => state.capture?.([{
      source: "conversation",
      index_in_conv: 1,
      bot_reply_message_id: "node",
      tts_content: "image",
      conversation_id: "conversation",
      message_id: "message",
      create_time: 1,
      creation: {
        creation_type: "image",
        image: { image_ori_raw: { url }, key: "image", gen_params: "" },
      },
    }]));

    fireEvent.click(screen.getByRole("button", { name: "单条重新下载" }));

    await waitFor(() => expect(state.download).toHaveBeenCalledWith(
      [expect.objectContaining({ url })],
      expect.objectContaining({ onSave: expect.any(Function) }),
    ));
    expect(state.warning).not.toHaveBeenCalledWith("没有可下载的内容");
  });

  it("logs full download errors to the console and keeps the toast concise", async () => {
    const error = new Error(
      "下载失败: 403 Forbidden\n响应内容: CDN rejected the request",
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    state.sourceUrl.mockResolvedValue("https://example.test/video.mp4");
    state.download.mockRejectedValue(error);

    render(<App />);
    act(() => state.capture?.([{
      source: "conversation",
      index_in_conv: 1,
      bot_reply_message_id: "node",
      tts_content: "video",
      conversation_id: "conversation",
      message_id: "message",
      create_time: 1,
      creation: {
        creation_type: "image",
        image: { image_ori_raw: { url: "https://example.test/cover.jpg" }, key: "video", gen_params: "" },
      },
    }]));

    fireEvent.click(screen.getByRole("button", { name: "单条重新下载" }));

    await waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith("下载失败详情:", error);
      expect(state.error).toHaveBeenCalledWith("下载失败，详细信息请查看控制台");
    });
    consoleError.mockRestore();
  });
});

describe("capture notification preference", () => {
  it("persists a preference changed before its database ID has loaded", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "关闭捕获通知" }));
    await waitFor(async () => {
      expect((await db.setting.where("key").equals("show_capture_notification").first())?.value).toBe(false);
    });
  });
  it("does not enable notifications before the saved preference has loaded", () => {
    const { rerender } = render(<App />);
    capture("before-settings-load");
    expect(state.info).not.toHaveBeenCalled();

    state.settings = [{ key: "show_capture_notification", value: false }];
    rerender(<App />);
    capture("after-settings-load");
    expect(state.info).not.toHaveBeenCalled();
  });

  it("uses the current preference for subsequent captures", () => {
    state.settings = [{ key: "show_capture_notification", value: true }];
    const { rerender } = render(<App />);
    capture("enabled");
    expect(state.info).toHaveBeenCalledTimes(1);
    state.settings = [{ key: "show_capture_notification", value: false }];
    rerender(<App />);
    capture("disabled");
    expect(state.info).toHaveBeenCalledTimes(1);
  });

  it("keeps notifications disabled across repeated page and database reopenings", async () => {
    state.useRealSettings = true;
    const firstPage = render(<App />);
    await waitFor(() => expect(screen.getByTestId("capture-preference").textContent).toBe("true"));
    fireEvent.click(screen.getByRole("button", { name: "关闭捕获通知" }));
    await waitFor(() => expect(screen.getByTestId("capture-preference").textContent).toBe("false"));
    firstPage.unmount();

    for (let page = 0; page < 20; page++) {
      db.close();
      await db.open();
      state.capture = undefined;
      const nextPage = render(<App />);
      capture(`page-${page}-loading`);
      await waitFor(() => expect(screen.getByTestId("capture-preference").textContent).toBe("false"));
      capture(`page-${page}-loaded`);
      expect(state.info).not.toHaveBeenCalled();
      nextPage.unmount();
    }
  });
});
