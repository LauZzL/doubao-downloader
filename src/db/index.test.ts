import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, SETTING_DEFAULTS, SettingService } from "./index";

beforeEach(async () => {
  await db.setting.clear();
});

describe("settings initialization", () => {
  it("preserves saved false and custom values across initialization and reopening", async () => {
    await db.setting.bulkAdd([
      { key: "show_capture_notification", value: false },
      { key: "panel_shortcut", value: "" },
      { key: "download_concurrency", value: 12 },
    ]);
    const service = new SettingService();
    await service.initDB();
    db.close();
    await db.open();
    await service.initDB();
    expect(await db.setting.count()).toBe(SETTING_DEFAULTS.length);
    expect((await db.setting.where("key").equals("show_capture_notification").first())?.value).toBe(false);
    expect((await db.setting.where("key").equals("panel_shortcut").first())?.value).toBe("");
    expect((await db.setting.where("key").equals("download_concurrency").first())?.value).toBe(12);
  });

  it("allows overlapping initializations without duplicate-key errors", async () => {
    await Promise.all([new SettingService().initDB(), new SettingService().initDB()]);
    expect(await db.setting.count()).toBe(SETTING_DEFAULTS.length);
  });

  it.each(["initialize-first", "save-first"])("preserves a change during initialization (%s)", async (order) => {
    const service = new SettingService();
    const initialize = () => service.initDB();
    const save = () => service.updateSetting({ key: "show_capture_notification", value: false });
    await Promise.all(order === "initialize-first" ? [initialize(), save()] : [save(), initialize()]);
    db.close();
    await db.open();
    await service.initDB();
    expect(await db.setting.count()).toBe(SETTING_DEFAULTS.length);
    expect((await db.setting.where("key").equals("show_capture_notification").first())?.value).toBe(false);
  });

  it("uses the setting key even if the supplied ID belongs to another preference", async () => {
    const service = new SettingService();
    await service.initDB();
    const shortcut = await db.setting.where("key").equals("panel_shortcut").first();
    await service.updateSetting({ id: shortcut!.id, key: "show_capture_notification", value: false });
    expect((await db.setting.where("key").equals("show_capture_notification").first())?.value).toBe(false);
    expect(await db.setting.get(shortcut!.id!)).toEqual(shortcut);
  });
});
