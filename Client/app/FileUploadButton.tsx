import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { File, Folder } from "lucide-react";

type fileUploadBtn = {
  inputRef: any;
  folderInputRef: any;
  folderBtn: any;
  handleFileChange: any;
  uploadBtn: any;
  disabled?: boolean;
};
const FileUploadBtn = ({
  inputRef,
  folderInputRef,
  folderBtn,
  handleFileChange,
  uploadBtn,
  disabled,
}: fileUploadBtn) => {
  return (
    <>
      <Input
        type="file"
        multiple
        style={{ display: "none" }}
        ref={inputRef}
        onChange={(e) => handleFileChange(e)}
      />
      <Input
        type="file"
        aria-label="Folder input"
        webkitdirectory=""
        style={{ display: "none" }}
        ref={folderInputRef}
        onChange={(e) => handleFileChange(e)}
      />
      <Button
        type="button"
        onClick={uploadBtn}
        disabled={disabled}
        className=" flex gap-x-2"
      >
        <File size={15} />
        Select files
      </Button>
      <Button
        type="button"
        onClick={folderBtn}
        disabled={disabled}
        className=" flex gap-x-2"
      >
        <Folder size={15} />
        Select folder
      </Button>
    </>
  );
};

export default FileUploadBtn;
