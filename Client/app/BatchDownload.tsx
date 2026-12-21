import React from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import TransferProgress, { type TransferControlsProps } from "./TransferProgress";
import { downloadProgress } from "@/lib/transfer/progress";
import { truncateString } from "./truncate";
import { formatSize, type IncomingPhase } from "./FileDownload";

export type BatchView = {
  count: number;
  bytes: number;
  phase: IncomingPhase;
  name: string;
  done: number;
  failed: number;
};

const BatchDownload = ({ view, onAccept, onDecline, controls }: { view: BatchView; onAccept: () => void; onDecline: () => void; controls?: TransferControlsProps }) => {
  const { count, bytes, phase, name, done, failed } = view;
  const offering = phase === "offered" || phase === "opening";
  return (
    <div className="flex flex-col border rounded-lg px-3 py-3 w-full gap-y-2">
      <Label className="font-semibold text-[16px]">Download</Label>
      <div className="flex flex-col border rounded-lg px-3 py-3 text-sm w-full gap-y-2">
        <div className="flex justify-between items-center gap-x-2">
          <div className="flex flex-col">
            <span>
              {count} files · {formatSize(bytes)}
            </span>
            {phase === "receiving" ? (
              <span className="text-xs text-muted-foreground">
                Receiving {Math.min(done + failed + 1, count)} of {count}: {truncateString(name)}
              </span>
            ) : null}
            {phase === "done" ? (
              <span className="text-xs text-muted-foreground">
                {failed === 0 ? `${done} received, verified ✓` : `${done} of ${count} received, ${failed} failed`}
              </span>
            ) : null}
          </div>
          {offering ? (
            <div className="flex gap-x-2">
              <Button type="button" aria-label="Accept all files" className="h-[30px] px-2" disabled={phase === "opening"} onClick={onAccept}>
                Accept all
              </Button>
              <Button type="button" variant="outline" aria-label="Decline files" className="h-[30px] px-2" disabled={phase === "opening"} onClick={onDecline}>
                Decline
              </Button>
            </div>
          ) : null}
        </div>
        {phase === "receiving" ? <TransferProgress store={downloadProgress} label="Download progress" controls={controls} /> : null}
      </div>
    </div>
  );
};

export default BatchDownload;
