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
vi.mock("./hooks/use-download", () => ({ useDownload: () => ({ download: vi.fn() }) }));
vi.mock("./hooks/use-deleted-media-keys", () => ({ useDeletedMediaKeys: () => new Set() }));
vi.mock("./components/Indicator", () => ({ Indicator: () => null }));
vi.mock("./components/MainPanel/MainPanel", () => ({ default: () => null }));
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
vi.mock("./utils/video-url", () => ({ getSourceDownloadUrl: vi.fn() }));
vi.mock("@douyinfe/semi-ui-19", () => ({
  Button: () => null,
  Typography: Object.assign(() => null, { Text: () => null }),
  Notification: { config: vi.fn(), error: vi.fn(), info: state.info },
  Toast: { success: vi.fn(), error: vi.fn() },
}));

function capture(id: string) {
  act(() => state.capture?.([{
    message_id: id,
    creation: { creation_type: "image", image: { key: id } },
  } as ConvMessage]));
}

beforeEach(async () => {
  await db.setting.clear();
  state.settings = undefined;
  state.capture = undefined;
  state.info.mockClear();
  state.useRealSettings = false;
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
