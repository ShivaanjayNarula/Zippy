import React from "react";
import { Button } from "@/components/ui/button";
import { Upload } from "lucide-react";
import TransferProgress from "./TransferProgress";
import { uploadProgress } from "@/lib/transfer/progress";
import { truncateString } from "./truncate";

type fileUploadProps = {
  fileName: string;
  handleClick: any;
  showProgress: boolean;
  disabled: boolean;
  status?: string;
};

const FileUpload = ({
  fileName,
  handleClick,
  showProgress,
  disabled,
  status,
}: fileUploadProps) => {
  return (
    <div className="flex flex-col border rounded-lg  px-3 py-3 text-sm w-full gap-y-2">
      <div className="flex justify-between items-center">
        <div className="flex">{truncateString(fileName)}</div>
        <div className="flex">
          <Button
            type="button"
            aria-label="Send file"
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

      {status ? <p className="text-xs text-muted-foreground">{status}</p> : null}

      {showProgress ? (
        <div>
          <TransferProgress store={uploadProgress} label="Upload progress" />
        </div>
      ) : null}
    </div>
  );
};

export default FileUpload;
