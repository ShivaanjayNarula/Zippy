import React from "react";
import { Button } from "@/components/ui/button";
import { Upload } from "lucide-react";
import TransferProgress, { type TransferControlsProps } from "./TransferProgress";
import { uploadProgress } from "@/lib/transfer/progress";
import { truncateString } from "./truncate";
import type { FileStatus } from "@/lib/transfer/batch";

const STATUS_LABELS: Record<FileStatus, string> = {
  queued: "queued",
  sending: "sending",
  verified: "sent · verified ✓",
  failed: "failed",
};

type fileUploadProps = {
  fileName: string;
  handleClick: any;
  showProgress: boolean;
  disabled: boolean;
  status?: string;
  items?: { name: string; status: FileStatus }[];
  controls?: TransferControlsProps;
};

const FileUpload = ({
  fileName,
  handleClick,
  showProgress,
  disabled,
  status,
  items,
  controls,
}: fileUploadProps) => {
  return (
    <div className="flex flex-col border rounded-lg  px-3 py-3 text-sm w-full gap-y-2">
      <div className="flex justify-between items-center">
        <div className="flex">{truncateString(fileName)}</div>
        <div className="flex">
          <Button
            type="button"
            aria-label={items ? "Send files" : "Send file"}
            disabled={disabled}
            className="h-[30px] px-2"
            onClick={() => {
              handleClick();
            }}
          >
            <Upload size={15} />
          </Button>
        </div>
      </div>

      {items ? (
        <ul aria-label="Files to send" className="flex flex-col gap-y-1 text-xs">
          {items.map((item, i) => (
            <li key={i} className="flex justify-between gap-x-2">
              <span>{truncateString(item.name)}</span>
              <span className="text-muted-foreground">{STATUS_LABELS[item.status]}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {status ? <p className="text-xs text-muted-foreground">{status}</p> : null}

      {showProgress ? (
        <div>
          <TransferProgress store={uploadProgress} label="Upload progress" controls={controls} />
        </div>
      ) : null}
    </div>
  );
};

export default FileUpload;
