import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { File } from "lucide-react";

type fileUploadBtn = {
  inputRef: any;
  handleFileChange: any;
  uploadBtn: any;
  disabled?: boolean;
};
const FileUploadBtn = ({
  inputRef,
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
      <Button
        type="button"
        onClick={uploadBtn}
        disabled={disabled}
        className=" flex gap-x-2"
      >
        <File size={15} />
        Select files
      </Button>
    </>
  );
};

export default FileUploadBtn;
