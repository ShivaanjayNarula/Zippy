import React, { useSyncExternalStore } from "react";
import { Progress } from "@/components/ui/progress";
import type { ProgressStore } from "@/lib/transfer/progress";

const TransferProgress = ({ store, label }: { store: ProgressStore; label: string }) => {
  const value = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return <Progress aria-label={label} value={value} className="h-1" />;
};

export default TransferProgress;
