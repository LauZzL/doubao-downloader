import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Setting } from "@/types";
import useSetting from "./use-setting";

afterEach(() => vi.useRealTimers());

describe("useSetting persistence", () => {
  it("keeps a pending edit when a live query returns a new settings object", () => {
    vi.useFakeTimers();
    const updateSetting = vi.fn();
    const setting: Setting = { id: 1, key: "panel_shortcut", value: "Alt + D" };
    const { result, rerender } = renderHook(
      ({ item }) => useSetting(item, updateSetting),
      { initialProps: { item: setting } },
    );

    act(() => result.current.onChange("Ctrl + D"));
    rerender({ item: { ...setting } });
    expect(result.current.value).toBe("Ctrl + D");
    act(() => vi.advanceTimersByTime(500));
    expect(updateSetting).toHaveBeenCalledWith(setting, "Ctrl + D");
  });

  it("saves through the latest callback and loaded database ID without cancelling the edit", () => {
    vi.useFakeTimers();
    const originalSave = vi.fn();
    const latestSave = vi.fn();
    const setting: Setting = { key: "panel_shortcut", value: "Alt + D" };
    const { result, rerender } = renderHook(
      ({ item, save }) => useSetting(item, save),
      { initialProps: { item: setting, save: originalSave } },
    );
    act(() => result.current.onChange("Ctrl + D"));
    const loadedSetting = { ...setting, id: 8 };
    rerender({ item: loadedSetting, save: latestSave });
    act(() => result.current.flush());
    expect(originalSave).not.toHaveBeenCalled();
    expect(latestSave).toHaveBeenCalledExactlyOnceWith(loadedSetting, "Ctrl + D");
  });

  it("syncs an external preference change when its value changes", () => {
    const setting: Setting = { id: 1, key: "panel_shortcut", value: "Alt + D" };
    const { result, rerender } = renderHook(
      ({ item }) => useSetting(item, vi.fn()),
      { initialProps: { item: setting } },
    );
    rerender({ item: { ...setting, value: "Shift + D" } });
    expect(result.current.value).toBe("Shift + D");
  });
});
