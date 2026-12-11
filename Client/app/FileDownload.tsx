import React from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { saveAs } from "file-saver";
import TransferProgress from "./TransferProgress";
import { downloadProgress } from "@/lib/transfer/progress";
import { truncateString } from "./truncate";

type fileDownloadProps = {
  fileReceivingStatus: boolean;
  fileName: string;
  fileRawData: any;
};

const FileDownload = ({
  fileName,
  fileReceivingStatus,
  fileRawData,
}: fileDownloadProps) => {
  const handleFileDownload = (fileRawData: any, tempFile: any) => {
    const blob = fileRawData;
    saveAs(blob, tempFile);
  };
  return (
    <>
      <div className="flex flex-col border rounded-lg  px-3 py-3 w-full gap-y-2">
        <div>
          <Label className=" font-semibold text-[16px]">Download</Label>
        </div>
        <div className="flex flex-col border rounded-lg  px-3 py-3 text-sm w-full gap-y-2">
          <div className="flex justify-between items-center">
            <div className="flex">
              {fileReceivingStatus ? "Receiving..." : truncateString(fileName)}
            </div>
            <div className="flex">
              <Button
                type="button"
                aria-label="Download file"
                // variant="outline"
                className="h-[30px] px-2"
                disabled={!fileRawData}
                onClick={() => handleFileDownload(fileRawData, fileName)}
              >
                <Download size={15} />
              </Button>
            </div>
          </div>

          {fileReceivingStatus ? (
            <div>
              <TransferProgress store={downloadProgress} label="Download progress" />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
};

export default FileDownload;
