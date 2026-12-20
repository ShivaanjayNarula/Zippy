import React, { useSyncExternalStore } from "react";
import { Progress } from "@/components/ui/progress";
import type { ProgressStore } from "@/lib/transfer/progress";

const formatEta = (sec: number) => {
  const total = Math.ceil(sec);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

const TransferProgress = ({ store, label }: { store: ProgressStore; label: string }) => {
  const { percent, bytesPerSec, etaSec } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const showStats = percent > 0 && percent < 100;
  return (
    <>
      <Progress aria-label={label} value={percent} className="h-1" />
      {showStats && (
        <p className="mt-1 text-xs text-muted-foreground">
          {bytesPerSec === null || etaSec === null ? "…" : `${(bytesPerSec / 1e6).toFixed(1)} MB/s · ${formatEta(etaSec)} left`}
        </p>
      )}
    </>
  );
};

export default TransferProgress;
