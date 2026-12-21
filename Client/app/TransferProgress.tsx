import React, { useSyncExternalStore } from "react";
import { Pause, Play, X } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import type { ProgressStore } from "@/lib/transfer/progress";

export const formatEta = (sec: number) => {
  const total = Math.ceil(sec);
  const pad = (n: number) => String(n).padStart(2, "0");
  const s = pad(total % 60);
  return total >= 3600 ? `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${s}` : `${Math.floor(total / 60)}:${s}`;
};

export type TransferAction = "pause" | "resume" | "cancel";

export type TransferControlsProps = {
  pausedBy: "me" | "partner" | null;
  partner: string;
  onAct: (action: TransferAction) => void;
};

const TransferControls = ({ pausedBy, partner, onAct }: TransferControlsProps) => (
  <div className="flex items-center justify-end gap-x-2">
    {pausedBy ? <span role="status" className="text-xs text-muted-foreground">Paused by {pausedBy === "me" ? "you" : partner}</span> : null}
    <Button
      type="button"
      variant="outline"
      aria-label={pausedBy ? "Resume transfer" : "Pause transfer"}
      className="h-[30px] px-2"
      onClick={() => onAct(pausedBy ? "resume" : "pause")}
    >
      {pausedBy ? <Play size={15} /> : <Pause size={15} />}
    </Button>
    <Button type="button" variant="outline" aria-label="Cancel transfer" className="h-[30px] px-2" onClick={() => onAct("cancel")}>
      <X size={15} />
    </Button>
  </div>
);

const TransferProgress = ({ store, label, controls }: { store: ProgressStore; label: string; controls?: TransferControlsProps }) => {
  const { percent, bytesPerSec, etaSec, paused } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const showStats = percent > 0 && percent < 100;
  return (
    <>
      <Progress aria-label={label} value={percent} className="h-1" />
      <p className="mt-1 h-4 text-xs text-muted-foreground">
        {showStats && (paused ? "Paused" : bytesPerSec === null || etaSec === null ? "…" : `${(bytesPerSec / 1e6).toFixed(1)} MB/s · ${formatEta(etaSec)} left`)}
      </p>
      {controls ? <TransferControls {...controls} /> : null}
    </>
  );
};

export default TransferProgress;
