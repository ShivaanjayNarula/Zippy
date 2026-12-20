import React, { useSyncExternalStore } from "react";
import { Progress } from "@/components/ui/progress";
import type { ProgressStore } from "@/lib/transfer/progress";

export const formatEta = (sec: number) => {
  const total = Math.ceil(sec);
  const pad = (n: number) => String(n).padStart(2, "0");
  const s = pad(total % 60);
  return total >= 3600 ? `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${s}` : `${Math.floor(total / 60)}:${s}`;
};

const TransferProgress = ({ store, label }: { store: ProgressStore; label: string }) => {
  const { percent, bytesPerSec, etaSec } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const showStats = percent > 0 && percent < 100;
  return (
    <>
      <Progress aria-label={label} value={percent} className="h-1" />
      <p className="mt-1 h-4 text-xs text-muted-foreground">
        {showStats && (bytesPerSec === null || etaSec === null ? "…" : `${(bytesPerSec / 1e6).toFixed(1)} MB/s · ${formatEta(etaSec)} left`)}
      </p>
    </>
  );
};

export default TransferProgress;
