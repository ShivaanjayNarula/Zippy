import React from "react";
import { Button } from "@/components/ui/button";
import { Upload } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { truncateString } from "./truncate";

type fileUploadProps = {
  fileName: string;
  fileProgress: number;
  handleClick: any;
  showProgress: boolean;
  disabled: boolean;
};

const FileUpload = ({
  fileName,
  fileProgress,
  handleClick,
  showProgress,
  disabled,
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

      {showProgress ? (
        <div>
          <Progress aria-label="Upload progress" value={fileProgress} className="h-1" />
        </div>
      ) : null}
    </div>
  );
};

export default FileUpload;
