import { useSyncExternalStore } from "react";

const query = () => window.matchMedia("(prefers-reduced-motion: reduce)");

const subscribe = (cb: () => void) => {
  const mq = query();
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const getSnapshot = () => {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return (
    query().matches ||
    nav.connection?.saveData === true ||
    (nav.deviceMemory ?? Infinity) <= 4 ||
    navigator.hardwareConcurrency <= 4
  );
};

/** True when decorative effects should be skipped: reduced motion, Save-Data or a low-end device. */
export const useLowMotion = () =>
  useSyncExternalStore(subscribe, getSnapshot, () => true);
