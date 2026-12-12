import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { debounce } from "lodash";
import { Setting } from "@/types";

export default function useSetting<T>(
  setting: Setting | undefined,
  updateSetting: (item: Setting, value: T) => void,
  delay: number = 500,
) {
  const [localValue, setLocalValue] = useState<T>(setting?.value);
  const latest = useRef({ setting, updateSetting });
  latest.current = { setting, updateSetting };
  const settingKey = setting?.key;
  const settingValue = setting?.value;

  useEffect(() => {
    if (settingKey) {
      setLocalValue(settingValue as T);
    }
  }, [settingKey, settingValue]);

  const debouncedUpdate = useMemo(
    () => debounce((value: T) => {
      const { setting: currentSetting, updateSetting: save } = latest.current;
      if (currentSetting) {
        save(currentSetting, value);
      }
    }, delay),
    [delay],
  );

  useEffect(() => {
    return () => {
      debouncedUpdate.cancel();
    };
  }, [debouncedUpdate]);

  const flush = useCallback(() => {
    debouncedUpdate.flush();
  }, [debouncedUpdate]);

  const handleChange = useCallback(
    (value: T) => {
      setLocalValue(value);
      debouncedUpdate(value);
    },
    [debouncedUpdate],
  );

  return {
    value: localValue,
    onChange: handleChange,
    flush,
  };
}
