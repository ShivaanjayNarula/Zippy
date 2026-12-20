import { useEffect } from "react";

export function startKeepAlive(): () => void {
  let sentinel: WakeLockSentinel | null = null;
  let stopped = false;
  let pending = false;

  const acquire = () => {
    if (!navigator.wakeLock || sentinel || pending) return;
    pending = true;
    navigator.wakeLock
      .request("screen")
      .then((lock) => {
        pending = false;
        if (stopped) {
          lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        lock.addEventListener("release", () => {
          if (sentinel === lock) sentinel = null;
        });
      })
      .catch(() => {
        pending = false;
      });
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") acquire();
  };
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    e.preventDefault();
    e.returnValue = "";
  };

  acquire();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("beforeunload", onBeforeUnload);

  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("beforeunload", onBeforeUnload);
    sentinel?.release().catch(() => {});
    sentinel = null;
  };
}

export function useKeepAlive(active: boolean) {
  useEffect(() => (active ? startKeepAlive() : undefined), [active]);
}
