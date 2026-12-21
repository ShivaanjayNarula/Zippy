import React from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import TransferProgress, { type TransferControlsProps } from "./TransferProgress";
import { downloadProgress } from "@/lib/transfer/progress";
import { truncateString } from "./truncate";

export type IncomingPhase = "offered" | "opening" | "receiving" | "done";

type fileDownloadProps = {
  fileName: string;
  fileSize: number;
  phase: IncomingPhase;
  onAccept: () => void;
  onDecline: () => void;
  controls?: TransferControlsProps;
};

const UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatSize(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${UNITS[unit]}`;
}

const FileDownload = ({ fileName, fileSize, phase, onAccept, onDecline, controls }: fileDownloadProps) => {
  return (
    <>
      <div className="flex flex-col border rounded-lg  px-3 py-3 w-full gap-y-2">
        <div>
          <Label className=" font-semibold text-[16px]">Download</Label>
        </div>
        <div className="flex flex-col border rounded-lg  px-3 py-3 text-sm w-full gap-y-2">
          <div className="flex justify-between items-center gap-x-2">
            <div className="flex flex-col">
              <span>{truncateString(fileName)}</span>
              <span className="text-xs text-muted-foreground">
                {formatSize(fileSize)}
                {phase === "receiving" ? " · Receiving..." : phase === "done" ? " · Received · verified ✓" : ""}
              </span>
            </div>
            {phase === "offered" || phase === "opening" ? (
              <div className="flex gap-x-2">
                <Button
                  type="button"
                  aria-label="Accept file"
                  className="h-[30px] px-2"
                  disabled={phase === "opening"}
                  onClick={onAccept}
                >
                  Accept
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  aria-label="Decline file"
                  className="h-[30px] px-2"
                  disabled={phase === "opening"}
                  onClick={onDecline}
                >
                  Decline
                </Button>
              </div>
            ) : null}
          </div>

          {phase === "receiving" || phase === "done" ? (
            <div>
              <TransferProgress store={downloadProgress} label="Download progress" controls={phase === "receiving" ? controls : undefined} />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
};

export default FileDownload;
